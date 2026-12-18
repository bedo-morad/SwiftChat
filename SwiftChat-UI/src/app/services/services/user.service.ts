/* eslint-disable */

import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { BaseService } from '../base-service';
import { ApiConfiguration } from '../api-configuration';
import { StrictHttpResponse } from '../strict-http-response';

import { getAllUsersExceptSelf } from '../fn/user/get-all-users-except-self';
import { GetAllUsersExceptSelf$Params } from '../fn/user/get-all-users-except-self';
import { UserResponse } from '../models/user-response';

@Injectable({ providedIn: 'root' })
export class UserService extends BaseService {
  constructor(config: ApiConfiguration, http: HttpClient) {
    super(config, http);
  }

  /** Path part for operation `getAllUsersExceptSelf()` */
  static readonly GetAllUsersExceptSelfPath = '/api/v1/users';

  /**
   * This method provides access to the full `HttpResponse`, allowing access to response headers.
   * To access only the response body, use `getAllUsersExceptSelf()` instead.
   *
   * This method doesn't expect any request body.
   */
  getAllUsersExceptSelf$Response(params?: GetAllUsersExceptSelf$Params, context?: HttpContext): Observable<StrictHttpResponse<Array<UserResponse>>> {
    const obs = getAllUsersExceptSelf(this.http, this.rootUrl, params, context);
    return obs;
  }

  /**
   * This method provides access only to the response body.
   * To access the full response (for headers, for example), `getAllUsersExceptSelf$Response()` instead.
   *
   * This method doesn't expect any request body.
   */
  getAllUsersExceptSelf(params?: GetAllUsersExceptSelf$Params, context?: HttpContext): Observable<Array<UserResponse>> {
    const resp = this.getAllUsersExceptSelf$Response(params, context);
    return resp.pipe(
      map((r: StrictHttpResponse<Array<UserResponse>>): Array<UserResponse> => r.body)
    );
  }

}
