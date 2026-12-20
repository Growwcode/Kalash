import React, { useState } from 'react';
import { EmptyState, PageHeader } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import type { PublicRestaurantDto, UserProfileDto } from '../core/contracts';

export function FeedbackPage({
  api,
  user,
  selectedRestaurant,
  onOpenLogin,
  pushToast,
}: {
  api: KalasApiClient;
  user: UserProfileDto | null;
  selectedRestaurant: PublicRestaurantDto | null;
  onOpenLogin: () => void;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [fbForm, setFbForm] = useState({ rating: 5, comment: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRestaurant) return;
    try {
      await api.post('/api/v1/customer/feedback', {
        tenantId: selectedRestaurant.tenantId,
        branchId: selectedRestaurant.branchId,
        rating: fbForm.rating,
        comment: fbForm.comment,
      });
      pushToast('Thank you for your feedback!', 'success');
      setFbForm({ rating: 5, comment: '' });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to submit feedback', 'error');
    }
  };

  return (
    <>
      <PageHeader title="Rate Your Experience" subtitle="Feedback is routed directly to the branch manager." />
      {!user ? (
        <EmptyState title="Sign in to submit feedback" action={<button type="button" className="k-btn k-btn-primary" onClick={onOpenLogin}>Sign In</button>} />
      ) : (
        <form className="k-card" style={{ maxWidth: 480 }} onSubmit={handleSubmit}>
          <div className="k-field"><label className="k-label">Rating (1-5)</label><input className="k-input" type="number" min={1} max={5} value={fbForm.rating} onChange={(e) => setFbForm({ ...fbForm, rating: Number(e.target.value) })} /></div>
          <div className="k-field"><label className="k-label">Comments</label><textarea className="k-textarea" required rows={3} value={fbForm.comment} onChange={(e) => setFbForm({ ...fbForm, comment: e.target.value })} /></div>
          <button type="submit" className="k-btn k-btn-primary">Submit Feedback</button>
        </form>
      )}
    </>
  );
}
