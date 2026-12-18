/* eslint-disable */

import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { BaseService } from '../base-service';
import { ApiConfiguration } from '../api-configuration';
import { StrictHttpResponse } from '../strict-http-response';

import { ChatFavoriteResponse } from '../models/chat-favorite-response';
import { ChatResponse } from '../models/chat-response';
import { createChat } from '../fn/chat/create-chat';
import { CreateChat$Params } from '../fn/chat/create-chat';
import { getChatsByRecipientId } from '../fn/chat/get-chats-by-recipient-id';
import { GetChatsByRecipientId$Params } from '../fn/chat/get-chats-by-recipient-id';
import { setFavorite } from '../fn/chat/set-favorite';
import { SetFavorite$Params } from '../fn/chat/set-favorite';
import { StringResponse } from '../models/string-response';

@Injectable({ providedIn: 'root' })
export class ChatService extends BaseService {
  constructor(config: ApiConfiguration, http: HttpClient) {
    super(config, http);
  }

  /** Path part for operation `setFavorite()` */
  static readonly SetFavoritePath = '/api/v1/chats/{chatId}/favorite';

  /**
   * This method provides access to the full `HttpResponse`, allowing access to response headers.
   * To access only the response body, use `setFavorite()` instead.
   *
   * This method sends `application/json` and handles request body of type `application/json`.
   */
  setFavorite$Response(params: SetFavorite$Params, context?: HttpContext): Observable<StrictHttpResponse<ChatFavoriteResponse>> {
    const obs = setFavorite(this.http, this.rootUrl, params, context);
    return obs;
  }

  /**
   * This method provides access only to the response body.
   * To access the full response (for headers, for example), `setFavorite$Response()` instead.
   *
   * This method sends `application/json` and handles request body of type `application/json`.
   */
  setFavorite(params: SetFavorite$Params, context?: HttpContext): Observable<ChatFavoriteResponse> {
    const resp = this.setFavorite$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<ChatFavoriteResponse>): ChatFavoriteResponse => r.body)
    );
  }

  /** Path part for operation `getChatsByRecipientId()` */
  static readonly GetChatsByRecipientIdPath = '/api/v1/chats';

  /**
   * This method provides access to the full `HttpResponse`, allowing access to response headers.
   * To access only the response body, use `getChatsByRecipientId()` instead.
   *
   * This method doesn't expect any request body.
   */
  getChatsByRecipientId$Response(params?: GetChatsByRecipientId$Params, context?: HttpContext): Observable<StrictHttpResponse<Array<ChatResponse>>> {
    const obs = getChatsByRecipientId(this.http, this.rootUrl, params, context);
    return obs;
  }

  /**
   * This method provides access only to the response body.
   * To access the full response (for headers, for example), `getChatsByRecipientId$Response()` instead.
   *
   * This method doesn't expect any request body.
   */
  getChatsByRecipientId(params?: GetChatsByRecipientId$Params, context?: HttpContext): Observable<Array<ChatResponse>> {
    const resp = this.getChatsByRecipientId$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<Array<ChatResponse>>): Array<ChatResponse> => r.body)
    );
  }

  /** Path part for operation `createChat()` */
  static readonly CreateChatPath = '/api/v1/chats';

  /**
   * This method provides access to the full `HttpResponse`, allowing access to response headers.
   * To access only the response body, use `createChat()` instead.
   *
   * This method doesn't expect any request body.
   */
  createChat$Response(params: CreateChat$Params, context?: HttpContext): Observable<StrictHttpResponse<StringResponse>> {
    const obs = createChat(this.http, this.rootUrl, params, context);
    return obs;
  }

  /**
   * This method provides access only to the response body.
   * To access the full response (for headers, for example), `createChat$Response()` instead.
   *
   * This method doesn't expect any request body.
   */
  createChat(params: CreateChat$Params, context?: HttpContext): Observable<StringResponse> {
    const resp = this.createChat$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<StringResponse>): StringResponse => r.body)
    );
  }

}
