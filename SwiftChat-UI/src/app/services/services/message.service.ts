/* eslint-disable */

import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { BaseService } from '../base-service';
import { ApiConfiguration } from '../api-configuration';
import { StrictHttpResponse } from '../strict-http-response';

import { deleteMessage } from '../fn/message/delete-message';
import { DeleteMessage$Params } from '../fn/message/delete-message';
import { editMessage } from '../fn/message/edit-message';
import { EditMessage$Params } from '../fn/message/edit-message';
import { getMessageMedia } from '../fn/message/get-message-media';
import { GetMessageMedia$Params } from '../fn/message/get-message-media';
import { getMessagesByChatId } from '../fn/message/get-messages-by-chat-id';
import { GetMessagesByChatId$Params } from '../fn/message/get-messages-by-chat-id';
import { MessageResponse } from '../models/message-response';
import { saveMessage } from '../fn/message/save-message';
import { SaveMessage$Params } from '../fn/message/save-message';
import { setMessagesToSeen } from '../fn/message/set-messages-to-seen';
import { SetMessagesToSeen$Params } from '../fn/message/set-messages-to-seen';
import { uploadMessage } from '../fn/message/upload-message';
import { UploadMessage$Params } from '../fn/message/upload-message';
import { pinMessage } from '../fn/message/pin-message';
import { PinMessage$Params } from '../fn/message/pin-message';
import { unpinMessage } from '../fn/message/unpin-message';
import { UnpinMessage$Params } from '../fn/message/unpin-message';
import { PinMessageResponse } from '../models/pin-message-response';

@Injectable({ providedIn: 'root' })
export class MessageService extends BaseService {
  constructor(config: ApiConfiguration, http: HttpClient) {
    super(config, http);
  }

  /** Path part for operation `saveMessage()` */
  static readonly SaveMessagePath = '/api/v1/messages';

  /**
   * This method provides access to the full `HttpResponse`, allowing access to response headers.
   * To access only the response body, use `saveMessage()` instead.
   *
   * This method sends `application/json` and handles request body of type `application/json`.
   */
  saveMessage$Response(params: SaveMessage$Params, context?: HttpContext): Observable<StrictHttpResponse<MessageResponse>> {
    const obs = saveMessage(this.http, this.rootUrl, params, context);
    return obs;
  }

  /**
   * This method provides access only to the response body.
   * To access the full response (for headers, for example), `saveMessage$Response()` instead.
   *
   * This method sends `application/json` and handles request body of type `application/json`.
   */
  saveMessage(params: SaveMessage$Params, context?: HttpContext): Observable<MessageResponse> {
    const resp = this.saveMessage$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<MessageResponse>): MessageResponse => r.body)
    );
  }

  /** Path part for operation `setMessagesToSeen()` */
  static readonly SetMessagesToSeenPath = '/api/v1/messages';

  /**
   * This method provides access to the full `HttpResponse`, allowing access to response headers.
   * To access only the response body, use `setMessagesToSeen()` instead.
   *
   * This method doesn't expect any request body.
   */
  setMessagesToSeen$Response(params: SetMessagesToSeen$Params, context?: HttpContext): Observable<StrictHttpResponse<void>> {
    const obs = setMessagesToSeen(this.http, this.rootUrl, params, context);
    return obs;
  }

  /**
   * This method provides access only to the response body.
   * To access the full response (for headers, for example), `setMessagesToSeen$Response()` instead.
   *
   * This method doesn't expect any request body.
   */
  setMessagesToSeen(params: SetMessagesToSeen$Params, context?: HttpContext): Observable<void> {
    const resp = this.setMessagesToSeen$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<void>): void => r.body)
    );
  }

  /** Path part for operation `uploadMessage()` */
  static readonly UploadMessagePath = '/api/v1/messages/upload-media';

  /**
   * This method provides access to the full `HttpResponse`, allowing access to response headers.
   * To access only the response body, use `uploadMessage()` instead.
   *
   * This method sends `multipart/form-data` and handles request body of type `multipart/form-data`.
   */
  uploadMessage$Response(params: UploadMessage$Params, context?: HttpContext): Observable<StrictHttpResponse<MessageResponse>> {
    const obs = uploadMessage(this.http, this.rootUrl, params, context);
    return obs;
  }

  /**
   * This method provides access only to the response body.
   * To access the full response (for headers, for example), `uploadMessage$Response()` instead.
   *
   * This method sends `multipart/form-data` and handles request body of type `multipart/form-data`.
   */
  uploadMessage(params: UploadMessage$Params, context?: HttpContext): Observable<MessageResponse> {
    const resp = this.uploadMessage$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<MessageResponse>): MessageResponse => r.body)
    );
  }

  /** Path part for operation `deleteMessage()` */
  static readonly DeleteMessagePath = '/api/v1/messages/{messageId}';

  /**
   * This method provides access to the full `HttpResponse`, allowing access to response headers.
   * To access only the response body, use `deleteMessage()` instead.
   *
   * This method doesn't expect any request body.
   */
  deleteMessage$Response(params: DeleteMessage$Params, context?: HttpContext): Observable<StrictHttpResponse<void>> {
    const obs = deleteMessage(this.http, this.rootUrl, params, context);
    return obs;
  }

  /**
   * This method provides access only to the response body.
   * To access the full response (for headers, for example), `deleteMessage$Response()` instead.
   *
   * This method doesn't expect any request body.
   */
  deleteMessage(params: DeleteMessage$Params, context?: HttpContext): Observable<void> {
    const resp = this.deleteMessage$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<void>): void => r.body)
    );
  }

  /** Path part for operation `editMessage()` */
  static readonly EditMessagePath = '/api/v1/messages/{messageId}';

  /**
   * This method provides access to the full `HttpResponse`, allowing access to response headers.
   * To access only the response body, use `editMessage()` instead.
   *
   * This method sends `application/json` and handles request body of type `application/json`.
   */
  editMessage$Response(params: EditMessage$Params, context?: HttpContext): Observable<StrictHttpResponse<MessageResponse>> {
    const obs = editMessage(this.http, this.rootUrl, params, context);
    return obs;
  }

  /**
   * This method provides access only to the response body.
   * To access the full response (for headers, for example), `editMessage$Response()` instead.
   *
   * This method sends `application/json` and handles request body of type `application/json`.
   */
  editMessage(params: EditMessage$Params, context?: HttpContext): Observable<MessageResponse> {
    const resp = this.editMessage$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<MessageResponse>): MessageResponse => r.body)
    );
  }

  /** Path part for operation `getMessageMedia()` */
  static readonly GetMessageMediaPath = '/api/v1/messages/{messageId}/media';

  /**
   * This method provides access to the full `HttpResponse`, allowing access to response headers.
   * To access only the response body, use `getMessageMedia()` instead.
   *
   * This method doesn't expect any request body.
   */
  getMessageMedia$Response(params: GetMessageMedia$Params, context?: HttpContext): Observable<StrictHttpResponse<Blob>> {
    const obs = getMessageMedia(this.http, this.rootUrl, params, context);
    return obs;
  }

  /**
   * This method provides access only to the response body.
   * To access the full response (for headers, for example), `getMessageMedia$Response()` instead.
   *
   * This method doesn't expect any request body.
   */
  getMessageMedia(params: GetMessageMedia$Params, context?: HttpContext): Observable<Blob> {
    const resp = this.getMessageMedia$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<Blob>): Blob => r.body)
    );
  }

  /** Path part for operation `pinMessage()` */
  static readonly PinMessagePath = '/api/v1/messages/{messageId}/pin';

  pinMessage$Response(params: PinMessage$Params, context?: HttpContext): Observable<StrictHttpResponse<PinMessageResponse>> {
    const obs = pinMessage(this.http, this.rootUrl, params, context);
    return obs;
  }

  pinMessage(params: PinMessage$Params, context?: HttpContext): Observable<PinMessageResponse> {
    const resp = this.pinMessage$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<PinMessageResponse>): PinMessageResponse => r.body)
    );
  }

  /** Path part for operation `unpinMessage()` */
  static readonly UnpinMessagePath = '/api/v1/messages/{messageId}/pin';

  unpinMessage$Response(params: UnpinMessage$Params, context?: HttpContext): Observable<StrictHttpResponse<PinMessageResponse>> {
    const obs = unpinMessage(this.http, this.rootUrl, params, context);
    return obs;
  }

  unpinMessage(params: UnpinMessage$Params, context?: HttpContext): Observable<PinMessageResponse> {
    const resp = this.unpinMessage$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<PinMessageResponse>): PinMessageResponse => r.body)
    );
  }

  /** Path part for operation `getMessagesByChatId()` */
  static readonly GetMessagesByChatIdPath = '/api/v1/messages/chat/{chatId}';

  /**
   * This method provides access to the full `HttpResponse`, allowing access to response headers.
   * To access only the response body, use `getMessagesByChatId()` instead.
   *
   * This method doesn't expect any request body.
   */
  getMessagesByChatId$Response(params: GetMessagesByChatId$Params, context?: HttpContext): Observable<StrictHttpResponse<Array<MessageResponse>>> {
    const obs = getMessagesByChatId(this.http, this.rootUrl, params, context);
    return obs;
  }

  /**
   * This method provides access only to the response body.
   * To access the full response (for headers, for example), `getMessagesByChatId$Response()` instead.
   *
   * This method doesn't expect any request body.
   */
  getMessagesByChatId(params: GetMessagesByChatId$Params, context?: HttpContext): Observable<Array<MessageResponse>> {
    const resp = this.getMessagesByChatId$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<Array<MessageResponse>>): Array<MessageResponse> => r.body)
    );
  }

}
