package com.SwiftChat.SwiftChat.message;

import org.junit.jupiter.api.Test;
import com.SwiftChat.SwiftChat.interceptor.UserSynchronizerFilter;
import com.SwiftChat.SwiftChat.security.SecurityConfig;
import org.springframework.context.annotation.Import;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.mockito.Mockito;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.mockito.Mockito.when;
import static org.springframework.http.MediaType.APPLICATION_JSON;

@WebMvcTest(value = MessageController.class, excludeFilters = @ComponentScan.Filter(
        type = FilterType.ASSIGNABLE_TYPE, classes = UserSynchronizerFilter.class))
@Import(SecurityConfig.class)
class MessageControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private MessageService messageService;

    @TestConfiguration
    static class SliceBeans {
        // @EnableJpaAuditing on the application class would otherwise need JPA in this slice.
        @Bean
        static BeanFactoryPostProcessor removeJpaAuditingBeans() {
            return beanFactory -> {
                if (beanFactory instanceof BeanDefinitionRegistry registry) {
                    for (String name : registry.getBeanDefinitionNames()) {
                        if (name.contains("jpaAuditing") || name.contains("auditingEntityListener")
                                || name.equals("jpaMappingContext")) {
                            registry.removeBeanDefinition(name);
                        }
                    }
                }
            };
        }

        // Avoids issuer discovery against a running Keycloak in this slice.
        @Bean
        @Primary
        JwtDecoder jwtDecoder() {
            return Mockito.mock(JwtDecoder.class);
        }
    }

    @Test
    @WithMockUser(username = "sender-1")
    void deleteMessageReturns204AndDelegatesWithMessageId() throws Exception {
        mockMvc.perform(delete("/api/v1/messages/{messageId}", 7L).with(user("sender-1")))
                .andExpect(status().isNoContent());

        verify(messageService).deleteMessage(eq(7L), any(Authentication.class));
    }

    @Test
    @WithMockUser(username = "recipient-1")
    void deleteMessageReturns404WhenServiceRejects() throws Exception {
        doThrow(new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found"))
                .when(messageService).deleteMessage(eq(9L), any(Authentication.class));

        mockMvc.perform(delete("/api/v1/messages/{messageId}", 9L).with(user("recipient-1")))
                .andExpect(status().isNotFound());
    }

    @Test
    void deleteMessageReturns401WhenUnauthenticated() throws Exception {
        mockMvc.perform(delete("/api/v1/messages/{messageId}", 7L))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(username = "sender-1")
    void editMessageReturns200WithEditedAt() throws Exception {
        when(messageService.editMessage(eq(7L), any(EditMessageRequest.class), any(Authentication.class))).thenReturn(
                MessageResponse.builder().id(7L).content("updated").type(MessageType.TEXT)
                        .editedAt(java.time.LocalDateTime.of(2026, 1, 2, 11, 30)).build());

        mockMvc.perform(patch("/api/v1/messages/{messageId}", 7L).with(user("sender-1"))
                        .contentType(APPLICATION_JSON)
                        .content("{\"content\":\"updated\"}"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(APPLICATION_JSON))
                .andExpect(jsonPath("$.id").value(7))
                .andExpect(jsonPath("$.content").value("updated"))
                .andExpect(jsonPath("$.editedAt").exists());

        verify(messageService).editMessage(eq(7L), any(EditMessageRequest.class), any(Authentication.class));
    }

    @Test
    @WithMockUser(username = "sender-1")
    void editMessageReturns400ForBlankContent() throws Exception {
        mockMvc.perform(patch("/api/v1/messages/{messageId}", 7L).with(user("sender-1"))
                        .contentType(APPLICATION_JSON)
                        .content("{\"content\":\"   \"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void editMessageReturns401WhenUnauthenticated() throws Exception {
        mockMvc.perform(patch("/api/v1/messages/{messageId}", 7L)
                        .contentType(APPLICATION_JSON)
                        .content("{\"content\":\"updated\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(username = "recipient-1")
    void editMessageReturns404WhenServiceRejects() throws Exception {
        doThrow(new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found"))
                .when(messageService).editMessage(eq(9L), any(EditMessageRequest.class), any(Authentication.class));

        mockMvc.perform(patch("/api/v1/messages/{messageId}", 9L).with(user("recipient-1"))
                        .contentType(APPLICATION_JSON)
                        .content("{\"content\":\"updated\"}"))
                .andExpect(status().isNotFound());
    }

    @Test
    @WithMockUser(username = "sender-1")
    void editMessageReturns404ForMissingMessage() throws Exception {
        doThrow(new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found"))
                .when(messageService).editMessage(eq(99L), any(EditMessageRequest.class), any(Authentication.class));

        mockMvc.perform(patch("/api/v1/messages/{messageId}", 99L).with(user("sender-1"))
                        .contentType(APPLICATION_JSON)
                        .content("{\"content\":\"updated\"}"))
                .andExpect(status().isNotFound());
    }

    @Test
    @WithMockUser(username = "sender-1")
    void saveMessageReturns201WithCreatedMessageId() throws Exception {
        when(messageService.saveMessage(any(MessageRequest.class), any(Authentication.class))).thenReturn(
                MessageResponse.builder().id(42L).content("hello").type(MessageType.TEXT).build());

        mockMvc.perform(post("/api/v1/messages").with(user("sender-1"))
                        .contentType(APPLICATION_JSON)
                        .content("{\"chatId\":\"chat-1\",\"senderId\":\"sender-1\",\"recipientId\":\"recipient-1\",\"content\":\"hello\",\"messageType\":\"TEXT\"}"))
                .andExpect(status().isCreated())
                .andExpect(content().contentTypeCompatibleWith(APPLICATION_JSON))
                .andExpect(jsonPath("$.id").value(42));
    }

    @Test
    @WithMockUser(username = "sender-1")
    void getMessagesByChatIdReturns200AndDelegatesWithAuthentication() throws Exception {
        when(messageService.findChatMessages(eq("chat-1"), any(Authentication.class))).thenReturn(
                java.util.List.of(MessageResponse.builder().id(42L).content("hello").type(MessageType.TEXT).build()));

        mockMvc.perform(get("/api/v1/messages/chat/{chatId}", "chat-1").with(user("sender-1")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(42));

        verify(messageService).findChatMessages(eq("chat-1"), any(Authentication.class));
    }

    @Test
    @WithMockUser(username = "outsider-1")
    void getMessagesByChatIdReturns404WhenServiceRejects() throws Exception {
        when(messageService.findChatMessages(eq("chat-1"), any(Authentication.class)))
                .thenThrow(new ResponseStatusException(HttpStatus.NOT_FOUND, "Chat not found"));

        mockMvc.perform(get("/api/v1/messages/chat/{chatId}", "chat-1").with(user("outsider-1")))
                .andExpect(status().isNotFound());
    }

    @Test
    @WithMockUser(username = "sender-1")
    void pinMessageReturns200WithPinnedId() throws Exception {
        when(messageService.pinMessage(eq(7L), any(Authentication.class))).thenReturn(new PinMessageResponse("chat-1", 7L));

        mockMvc.perform(post("/api/v1/messages/{messageId}/pin", 7L).with(user("sender-1")))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(APPLICATION_JSON))
                .andExpect(jsonPath("$.chatId").value("chat-1"))
                .andExpect(jsonPath("$.pinnedMessageId").value(7));
        verify(messageService).pinMessage(eq(7L), any(Authentication.class));
    }

    @Test
    @WithMockUser(username = "sender-1")
    void unpinMessageReturns200WithNullPinnedId() throws Exception {
        when(messageService.unpinMessage(eq(7L), any(Authentication.class))).thenReturn(new PinMessageResponse("chat-1", null));

        mockMvc.perform(delete("/api/v1/messages/{messageId}/pin", 7L).with(user("sender-1")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.chatId").value("chat-1"))
                .andExpect(jsonPath("$.pinnedMessageId").value(org.hamcrest.Matchers.nullValue()));
        verify(messageService).unpinMessage(eq(7L), any(Authentication.class));
    }

    @Test
    @WithMockUser(username = "outsider-1")
    void pinMessageReturns404WhenServiceRejects() throws Exception {
        when(messageService.pinMessage(eq(7L), any(Authentication.class)))
                .thenThrow(new ResponseStatusException(HttpStatus.NOT_FOUND, "Chat not found"));

        mockMvc.perform(post("/api/v1/messages/{messageId}/pin", 7L).with(user("outsider-1")))
                .andExpect(status().isNotFound());
    }

    @Test
    void pinMessageReturns401WhenUnauthenticated() throws Exception {
        mockMvc.perform(post("/api/v1/messages/{messageId}/pin", 7L))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(username = "sender-1")
    void uploadMessageReturns201WithCreatedMessageId() throws Exception {
        when(messageService.uploadMessageMedia(eq("chat-1"), any(), eq(MessageType.IMAGE), any(Authentication.class))).thenReturn(
                MessageResponse.builder().id(43L).type(MessageType.IMAGE).build());

        mockMvc.perform(multipart("/api/v1/messages/upload-media").with(user("sender-1"))
                        .param("chatId", "chat-1")
                        .file(new org.springframework.mock.web.MockMultipartFile(
                                "file", "image.jpg", "image/jpeg", new byte[]{1})))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(43));
    }
}
