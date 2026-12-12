package com.kalas.hospitality.controller;

import com.kalas.hospitality.common.ApiResponse;
import com.kalas.hospitality.security.TenantAccessGuard;
import com.kalas.hospitality.security.TenantPrincipal;
import com.kalas.hospitality.service.MenuImageStorageService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/media")
public class MediaController {
    private final MenuImageStorageService menuImageStorageService;
    private final TenantAccessGuard guard;

    public MediaController(MenuImageStorageService menuImageStorageService, TenantAccessGuard guard) {
        this.menuImageStorageService = menuImageStorageService;
        this.guard = guard;
    }

    @PostMapping(value = "/menu-image", consumes = "multipart/form-data")
    public ApiResponse<Map<String, String>> uploadMenuImage(@RequestPart("file") MultipartFile file) {
        TenantPrincipal actor = guard.requireTenantPermission("menu.manage");
        String imageUrl = menuImageStorageService.storeMenuImage(actor.tenantId(), file);
        return ApiResponse.ok(Map.of("imageUrl", imageUrl));
    }
}
