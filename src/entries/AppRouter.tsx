import type { ComponentProps } from 'react';
import type { ClientOnErrorFunction } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ErrorBoundary, reportRenderError } from '../components/shared/ErrorBoundary';

// 渲染錯誤一定有 errorInfo；loader／action／導覽錯誤 React Router 不提供，那時 Sentry 會缺 component stack（目前沒有 loader）。
const onRouteError: ClientOnErrorFunction = (error, { errorInfo }) => reportRenderError(error, errorInfo?.componentStack);

/**
 * 掛上路由的最外層，main.tsx 與測試共用。
 * 頁面渲染出錯由 React Router 接住（畫面是 appRoutes 的 errorElement），從 onError 回報；
 * 外層 ErrorBoundary 只接路由本身的錯誤，同一個錯誤不會經過兩邊。
 */
export function AppRouter({ router }: Pick<ComponentProps<typeof RouterProvider>, 'router'>) {
  return (
    <ErrorBoundary>
      <RouterProvider router={router} onError={onRouteError} />
    </ErrorBoundary>
  );
}
