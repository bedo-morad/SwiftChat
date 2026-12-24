package com.SwiftChat.SwiftChat.file;

import io.micrometer.common.util.StringUtils;
import lombok.extern.slf4j.Slf4j;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

@Slf4j
public class FileUtils {

    /** Leading bytes {@link #detectImageExtension} needs to recognise every type. */
    public static final int IMAGE_SIGNATURE_LENGTH = 12;

    private FileUtils() {}

    /** Extension of a JPG, PNG, GIF or WebP file read from its leading bytes, empty for anything else. */
    public static Optional<String> detectImageExtension(byte[] header) {
        // One character per byte, so that signatures can be compared as text.
        String signature = new String(header, StandardCharsets.ISO_8859_1);
        if (signature.startsWith("\u00FF\u00D8\u00FF")) {
            return Optional.of("jpg");
        }
        if (signature.startsWith("\u0089PNG\r\n\u001A\n")) {
            return Optional.of("png");
        }
        if (signature.startsWith("GIF87a") || signature.startsWith("GIF89a")) {
            return Optional.of("gif");
        }
        if (signature.startsWith("RIFF") && signature.startsWith("WEBP", 8)) {
            return Optional.of("webp");
        }
        return Optional.empty();
    }

    public static byte[] readFileFromLocation(String filePath) {
        if (StringUtils.isEmpty(filePath)) {
            return new byte[0];
        }
        try {
            Path path = new File(filePath).toPath();
            return Files.readAllBytes(path);
        } catch (IOException e) {
            log.error("Could not read the file from the location {}", filePath, e);
        }
        return new byte[0];
    }
}
