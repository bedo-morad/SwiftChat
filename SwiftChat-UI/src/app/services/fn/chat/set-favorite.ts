/* eslint-disable */

import { HttpClient, HttpContext, HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { StrictHttpResponse } from '../../strict-http-response';
import { RequestBuilder } from '../../request-builder';

import { ChatFavoriteRequest } from '../../models/chat-favorite-request';
import { ChatFavoriteResponse } from '../../models/chat-favorite-response';

export interface SetFavorite$Params {
  chatId: string;
      body: ChatFavoriteRequest
}

export function setFavorite(http: HttpClient, rootUrl: string, params: SetFavorite$Params, context?: HttpContext): Observable<StrictHttpResponse<ChatFavoriteResponse>> {
  const rb = new RequestBuilder(rootUrl, setFavorite.PATH, 'put');
  if (params) {
    rb.path('chatId', params.chatId, {});
    rb.body(params.body, 'application/json');
  }

  return http.request(
    rb.build({ responseType: 'json', accept: 'application/json', context })
  ).pipe(
    filter((r: any): r is HttpResponse<any> => r instanceof HttpResponse),
    map((r: HttpResponse<any>) => {
      return r as StrictHttpResponse<ChatFavoriteResponse>;
    })
  );
}

setFavorite.PATH = '/api/v1/chats/{chatId}/favorite';
