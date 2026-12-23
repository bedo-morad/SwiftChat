package com.SwiftChat.SwiftChat.message;

import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/v1/messages")
@RequiredArgsConstructor
@Tag(name = "Message")
public class MessageController {

    private final MessageService messageService;

    @PostMapping
    @ApiResponse(responseCode = "201", description = "Created",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                    schema = @Schema(implementation = MessageResponse.class)))
    public ResponseEntity<MessageResponse> saveMessage(@RequestBody MessageRequest message, Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED).body(messageService.saveMessage(message, authentication));
    }

    @PostMapping(value = "/upload-media",consumes = "multipart/form-data")
    @ApiResponse(responseCode = "201", description = "Created",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                    schema = @Schema(implementation = MessageResponse.class)))
    public ResponseEntity<MessageResponse> uploadMessage(
            @RequestParam("chatId") String chatId,
            @RequestParam(value = "messageType", required = false, defaultValue = "IMAGE") MessageType messageType,
            @Parameter()
            @RequestParam("file") MultipartFile file,
            Authentication authentication
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(messageService.uploadMessageMedia(chatId, file, messageType, authentication));
    }

    @DeleteMapping("/{messageId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteMessage(
            @PathVariable("messageId") Long messageId,
            Authentication authentication
    ) {
        messageService.deleteMessage(messageId, authentication);
    }

    @PatchMapping("/{messageId}")
    @ApiResponse(responseCode = "200", description = "OK",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                    schema = @Schema(implementation = MessageResponse.class)))
    public ResponseEntity<MessageResponse> editMessage(
            @PathVariable("messageId") Long messageId,
            @Valid @RequestBody EditMessageRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(messageService.editMessage(messageId, request, authentication));
    }

    @PostMapping("/{messageId}/pin")
    @ApiResponse(responseCode = "200", description = "OK",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                    schema = @Schema(implementation = PinMessageResponse.class)))
    public ResponseEntity<PinMessageResponse> pinMessage(
            @PathVariable("messageId") Long messageId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(messageService.pinMessage(messageId, authentication));
    }

    @DeleteMapping("/{messageId}/pin")
    @ApiResponse(responseCode = "200", description = "OK",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                    schema = @Schema(implementation = PinMessageResponse.class)))
    public ResponseEntity<PinMessageResponse> unpinMessage(
            @PathVariable("messageId") Long messageId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(messageService.unpinMessage(messageId, authentication));
    }

    @PatchMapping
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void setMessagesToSeen(
            @RequestParam("chatId") String chatId,
            Authentication authentication
    ) {
        messageService.setMessagesToSeen(chatId, authentication);
    }

    @GetMapping("/chat/{chatId}")
    public ResponseEntity<List<MessageResponse>> getMessagesByChatId(
            @PathVariable("chatId") String chatId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(messageService.findChatMessages(chatId, authentication));
    }

    @GetMapping(value = "/{messageId}/media", produces = MediaType.APPLICATION_OCTET_STREAM_VALUE)
    @ApiResponse(responseCode = "200", description = "OK",
            content = @Content(mediaType = MediaType.APPLICATION_OCTET_STREAM_VALUE,
                    schema = @Schema(type = "string", format = "binary")))
    public ResponseEntity<byte[]> getMessageMedia(
            @PathVariable("messageId") Long messageId,
            Authentication authentication
    ) {
        return messageService.getMessageMedia(messageId, authentication);
    }
}
