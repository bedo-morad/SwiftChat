import {inject, Injectable} from '@angular/core';
import {catchError, defer, EMPTY, map, Observable, switchMap} from 'rxjs';
import {ChatResponse} from '../../services/models/chat-response';
import {MessageResponse} from '../../services/models/message-response';
import {MessageService} from '../../services/services/message.service';
import {isSupportedImage} from '../../utils/image-attachment';
import {KeycloakService} from '../../utils/keycloak/keycloak-service';
import {ToastService} from '../../utils/toast/toast-service';
import {ShownMessage} from './shown-message';

// Same as spring.servlet.multipart.max-file-size. Checked here because the server
// closes the connection on a larger file, so no status reaches the browser.
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const IMAGE_TOO_LARGE_MESSAGE = 'Images can be up to 50 MB';
const UNSUPPORTED_IMAGE_MESSAGE = 'Only JPG, PNG, GIF and WebP images can be sent';

/**
 * Sends messages and returns them as the conversation shows them. When that fails, it tells
 * the user and returns nothing. It keeps no state.
 */
@Injectable({providedIn: 'root'})
export class MessageSender {
  private readonly messageService = inject(MessageService);
  private readonly keycloakService = inject(KeycloakService);
  private readonly toast = inject(ToastService);

  /** A text as the conversation shows it until it is sent. */
  unsentText(chat: ChatResponse, content: string): MessageResponse {
    return this.ownMessage(chat, {type: 'TEXT', content});
  }

  text(chat: ChatResponse, text: ShownMessage): Observable<ShownMessage> {
    return this.messageService.saveMessage({
      body: {
        chatId: chat.id,
        senderId: this.keycloakService.userId,
        recipientId: this.recipientIn(chat),
        content: text.content,
        messageType: 'TEXT'
      }
    }).pipe(
      map(({id}) => this.sentMessage(chat, {...text, id})),
      catchError(() => this.fail('Could not send message. Try again.')),
    );
  }

  image(chat: ChatResponse, file: File): Observable<MessageResponse> {
    if (file.size > MAX_IMAGE_BYTES) {
      return this.fail(IMAGE_TOO_LARGE_MESSAGE);
    }
    return defer(() => readAsBase64(file)).pipe(
      switchMap(media => isSupportedImage(media)
        ? this.messageService.uploadMessage({chatId: chat.id!, body: {file}}).pipe(
          map(({id}) => this.sentMessage(chat, {id, type: 'IMAGE', content: 'Attachment', media})))
        : this.fail(UNSUPPORTED_IMAGE_MESSAGE)),
      catchError((error: {status?: number} | null) => this.fail(
        error?.status === 400 ? UNSUPPORTED_IMAGE_MESSAGE : 'Could not send image. Try again.')),
    );
  }

  voice(chat: ChatResponse, audio: Blob): Observable<MessageResponse> {
    const file = new File([audio], 'voice-message.webm', {type: audio.type});
    return this.messageService.uploadMessage({chatId: chat.id!, messageType: 'AUDIO', body: {file}}).pipe(
      map(({id}) => this.sentMessage(chat, {id, type: 'AUDIO', content: 'Voice message'})),
      catchError(() => this.fail('Could not send voice message. Try again.')),
    );
  }

  private fail(message: string): Observable<never> {
    this.toast.error(message);
    return EMPTY;
  }

  private recipientIn(chat: ChatResponse): string | undefined {
    return chat.senderId === this.keycloakService.userId ? chat.recipientId : chat.senderId;
  }

  private sentMessage(chat: ChatResponse, message: MessageResponse): MessageResponse {
    return {...this.ownMessage(chat, message), state: 'SENT'};
  }

  private ownMessage(chat: ChatResponse, message: MessageResponse): MessageResponse {
    return {
      ...message,
      senderId: this.keycloakService.userId,
      recipientId: this.recipientIn(chat),
      createdAt: new Date().toString()
    };
  }
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
