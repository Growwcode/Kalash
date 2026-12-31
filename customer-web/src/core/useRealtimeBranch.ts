import { useEffect, useRef, useState } from 'react';

export interface RealtimeMessage {
  eventId: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  branchId: string;
  occurredAt: string;
  payload: Record<string, unknown>;
}

export function useRealtimeBranch(options: {
  baseUrl?: string;
  wsUrl?: string;
  accessToken: string | null;
  branchId: string | null;
  topics: ('orders' | 'kitchen')[];
  onEvent: (msg: RealtimeMessage) => void;
}) {
  const { baseUrl, wsUrl: configuredWsUrl, accessToken, branchId, topics, onEvent } = options;
  const [connected, setConnected] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!accessToken || !branchId) {
      setConnected(false);
      return;
    }

    const envWs = configuredWsUrl?.trim();
    let wsUrl: string;
    if (envWs) {
      wsUrl = envWs;
    } else if (baseUrl && baseUrl.startsWith('http')) {
      wsUrl = baseUrl.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws';
    } else {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${proto}//${window.location.host}/ws`;
    }

    let closedByCleanup = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | undefined;

    const connect = () => {
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        setConnected(false);
        return;
      }

      socket.onopen = () => {
        socket?.send(
          `CONNECT\naccept-version:1.2\nhost:localhost\nAuthorization:Bearer ${accessToken}\nX-Branch-Id:${branchId}\n\n\0`
        );
      };

      socket.onmessage = (ev) => {
        const raw = typeof ev.data === 'string' ? ev.data : '';
        const frames = raw.split('\0').filter((f) => f.trim().length > 0);
        for (const frame of frames) {
          if (frame.startsWith('CONNECTED')) {
            setConnected(true);
            topics.forEach((topic, idx) => {
              socket?.send(`SUBSCRIBE\nid:sub-${idx}\ndestination:/topic/branches/${branchId}/${topic}\n\n\0`);
            });
          } else if (frame.startsWith('MESSAGE')) {
            const bodyIndex = frame.indexOf('\n\n');
            if (bodyIndex !== -1) {
              const bodyStr = frame.slice(bodyIndex + 2).trim();
              try {
                const parsed = JSON.parse(bodyStr) as RealtimeMessage;
                onEventRef.current(parsed);
              } catch {
                // ignore malformed frame
              }
            }
          }
        }
      };

      socket.onclose = () => {
        setConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };

      socket.onerror = () => {
        setConnected(false);
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send('DISCONNECT\n\n\0');
      }
      socket?.close();
    };
  }, [accessToken, baseUrl, branchId, topics.join(',')]);

  return { connected };
}

export function useRealtimeCustomer(options: {
  baseUrl?: string;
  wsUrl?: string;
  accessToken: string | null;
  tenantId?: string | null;
  tableId: string | null;
  orderIds: string[];
  onEvent: (msg: RealtimeMessage) => void;
}) {
  const { baseUrl, wsUrl: configuredWsUrl, accessToken, tenantId, tableId, orderIds, onEvent } = options;
  const [connected, setConnected] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  const destinations = [
    ...(tenantId ? [`/topic/public/website/${tenantId}`] : []),
    ...(tableId ? [`/topic/public/tables/${tableId}`] : []),
    ...orderIds.filter(Boolean).map((id) => `/topic/public/orders/${id}`),
  ];
  const destKey = destinations.join(',');

  useEffect(() => {
    if (destinations.length === 0) {
      setConnected(false);
      return;
    }

    const envWs = configuredWsUrl?.trim();
    let wsUrl: string;
    if (envWs) {
      wsUrl = envWs;
    } else if (baseUrl && baseUrl.startsWith('http')) {
      wsUrl = baseUrl.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws';
    } else {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${proto}//${window.location.host}/ws`;
    }

    let closedByCleanup = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | undefined;

    const connect = () => {
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        setConnected(false);
        return;
      }

      socket.onopen = () => {
        const authLine = accessToken
          ? `Authorization:Bearer ${accessToken}`
          : 'X-Guest-Session:1';
        socket?.send(`CONNECT\naccept-version:1.2\nhost:localhost\n${authLine}\n\n\0`);
      };

      socket.onmessage = (ev) => {
        const raw = typeof ev.data === 'string' ? ev.data : '';
        const frames = raw.split('\0').filter((f) => f.trim().length > 0);
        for (const frame of frames) {
          if (frame.startsWith('CONNECTED')) {
            setConnected(true);
            destinations.forEach((dest, idx) => {
              socket?.send(`SUBSCRIBE\nid:csub-${idx}\ndestination:${dest}\n\n\0`);
            });
          } else if (frame.startsWith('MESSAGE')) {
            const bodyIndex = frame.indexOf('\n\n');
            if (bodyIndex !== -1) {
              const bodyStr = frame.slice(bodyIndex + 2).trim();
              try {
                const parsed = JSON.parse(bodyStr) as RealtimeMessage;
                onEventRef.current(parsed);
              } catch {
                // ignore malformed frame
              }
            }
          }
        }
      };

      socket.onclose = () => {
        setConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };

      socket.onerror = () => {
        setConnected(false);
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send('DISCONNECT\n\n\0');
      }
      socket?.close();
    };
  }, [accessToken, baseUrl, configuredWsUrl, destKey]);

  return { connected };
}
