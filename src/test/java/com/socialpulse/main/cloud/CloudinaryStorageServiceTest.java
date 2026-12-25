package com.socialpulse.main.cloud;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class CloudinaryStorageServiceTest {
    @Test
    void parsesSocialPulseCloudinaryAssetUrlsSafely() {
        CloudinaryStorageService.AssetRef img = CloudinaryStorageService.parseCloudinaryUrl(
                "https://res.cloudinary.com/demo/image/upload/v1735000000/socialpulse/posts/user-1/abc-123.jpg");
        assertNotNull(img);
        assertEquals("image", img.resourceType());
        assertEquals("socialpulse/posts/user-1/abc-123", img.publicId());

        CloudinaryStorageService.AssetRef vid = CloudinaryStorageService.parseCloudinaryUrl(
                "https://res.cloudinary.com/demo/video/upload/socialpulse/stories/user-2/clip.mp4");
        assertNotNull(vid);
        assertEquals("video", vid.resourceType());
        assertEquals("socialpulse/stories/user-2/clip", vid.publicId());

        // Rejects non-Cloudinary hosts or unrelated folders
        assertNull(CloudinaryStorageService.parseCloudinaryUrl("https://evil.example.com/image/upload/socialpulse/posts/a/b.jpg"));
        assertNull(CloudinaryStorageService.parseCloudinaryUrl("https://res.cloudinary.com/demo/image/upload/other-app/photo.png"));
        assertNull(CloudinaryStorageService.parseCloudinaryUrl("javascript:alert(1)"));
    }

    @Test
    void deleteAssetReturnsFalseWhenUnconfigured() {
        CloudinaryStorageService service = new CloudinaryStorageService("", "", "");
        assertFalse(service.isConfigured());
        assertFalse(service.deleteAssetByUrl("https://res.cloudinary.com/demo/image/upload/socialpulse/posts/u/p.jpg"));
    }
}
