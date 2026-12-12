package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Service
public class MenuImageStorageService {
    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "image/jpeg",
            "image/jpg",
            "image/png",
            "image/webp",
            "image/gif"
    );

    private final Path uploadRoot;

    public MenuImageStorageService(@Value("${app.upload.dir:uploads}") String uploadDir) {
        this.uploadRoot = Paths.get(uploadDir).toAbsolutePath().normalize();
    }

    public Path getUploadRoot() {
        return uploadRoot;
    }

    public String storeMenuImage(String tenantId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("IMAGE_REQUIRED", "Please choose an image file to upload.");
        }
        String contentType = file.getContentType() == null ? "" : file.getContentType().toLowerCase(Locale.ROOT);
        if (!ALLOWED_CONTENT_TYPES.contains(contentType)) {
            throw ApiException.badRequest("INVALID_IMAGE_TYPE", "Only JPG, PNG, WEBP, or GIF images are allowed.");
        }
        if (file.getSize() > 5L * 1024 * 1024) {
            throw ApiException.badRequest("IMAGE_TOO_LARGE", "Image must be 5 MB or smaller.");
        }

        String ext = extensionFor(contentType, file.getOriginalFilename());
        String safeTenant = tenantId == null || tenantId.isBlank() ? "platform" : tenantId.replaceAll("[^a-zA-Z0-9_-]", "_");
        String filename = "menu-" + UUID.randomUUID().toString().replace("-", "") + ext;
        Path tenantDir = uploadRoot.resolve("menu").resolve(safeTenant);

        try {
            Files.createDirectories(tenantDir);
            Path target = tenantDir.resolve(filename);
            file.transferTo(target);
            return "/uploads/menu/" + safeTenant + "/" + filename;
        } catch (IOException ex) {
            throw ApiException.badRequest("IMAGE_UPLOAD_FAILED", "Could not store the uploaded image.");
        }
    }

    private static String extensionFor(String contentType, String originalName) {
        return switch (contentType) {
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            case "image/gif" -> ".gif";
            case "image/jpeg", "image/jpg" -> ".jpg";
            default -> {
                if (originalName != null) {
                    String lower = originalName.toLowerCase(Locale.ROOT);
                    if (lower.endsWith(".png")) yield ".png";
                    if (lower.endsWith(".webp")) yield ".webp";
                    if (lower.endsWith(".gif")) yield ".gif";
                }
                yield ".jpg";
            }
        };
    }
}
