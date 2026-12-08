import {Injectable, Injector, inject} from '@angular/core';

@Injectable({providedIn: 'root'})
export class ToastService {
  private readonly injector = inject(Injector);

  error(message: string): void {
    // Load the toast library on demand so it stays out of the initial bundle.
    void import('@ngxpert/hot-toast').then(({HotToastService}) => {
      this.injector.get(HotToastService).error(message, {
        theme: 'snackbar',
        position: 'top-right',
        duration: 4000,
        style: {
          background: '#181d1a',
          color: '#f5f7f6',
          border: '1px solid #344039',
        },
      });
    });
  }
}
