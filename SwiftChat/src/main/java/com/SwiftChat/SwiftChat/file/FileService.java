package com.SwiftChat.SwiftChat.file;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.NonNull;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

@Service
@Slf4j
@RequiredArgsConstructor
public class FileService {

    @Value("${application.file.uploads.media-output-path}")
    private String fileUploadPath;

    public String saveFile(
            @NonNull MultipartFile sourceFile,
            @NonNull String senderId
    ) {
        return saveFile(sourceFile, senderId, null);
    }

    public String saveFile(
            @NonNull MultipartFile sourceFile,
            @NonNull String senderId,
            @Nullable String forcedExtension
    ) {
        final String fileUploadSubPath = "users" + File.separator + senderId;
        return uploadFile(sourceFile, fileUploadSubPath, forcedExtension);
    }

    public void deleteFile(@Nullable String filePath) {
        if (filePath == null || filePath.isBlank()) {
            return;
        }
        try {
            boolean deleted = Files.deleteIfExists(Paths.get(filePath));
            log.debug("Deleted media file {}: {}", filePath, deleted);
        } catch (IOException e) {
            log.warn("Could not delete the file at {}", filePath, e);
        }
    }

    private String uploadFile(
            @NonNull MultipartFile sourceFile,
            @NonNull String fileUploadSubPath,
            @Nullable String forcedExtension
    ) {
        final String finalUploadPath = fileUploadPath + File.separator + fileUploadSubPath;
        File targetFolder = new File(finalUploadPath);
        if (!targetFolder.exists()) {
            boolean createdFolder = targetFolder.mkdirs();
            if (!createdFolder) {
                log.warn("Could not create the target folder at {}", targetFolder);
                return null;
            }
        }
        final String fileExtension = forcedExtension != null && !forcedExtension.isBlank()
                ? forcedExtension.toLowerCase()
                : getFileExtension(sourceFile.getOriginalFilename());
        String targetFilePath =
                finalUploadPath + File.separator + System.currentTimeMillis() + "." + fileExtension;
        Path targetPath = Paths.get(targetFilePath);
        try {
            Files.write(targetPath,sourceFile.getBytes());
            return targetFilePath;
        } catch (IOException e) {
            log.error("Could not write the file to the target path {}", targetPath, e);
        }
        return null;
    }

    private String getFileExtension(@Nullable String fileName) {
        if (fileName == null ||  fileName.isEmpty()) {
            return "";
        }
        int lastDotIndex = fileName.lastIndexOf('.');
        if (lastDotIndex == -1) {
            return "";
        }
        return fileName.substring(lastDotIndex + 1).toLowerCase();
    }
}
