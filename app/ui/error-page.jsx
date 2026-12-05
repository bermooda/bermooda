// app/ui/error-page.jsx
// The page Remix routes show for errors: the markup of the React Router
// ErrorBoundary in app/root.jsx.

/**
 * @param {import('remix/component').Handle<{
 *   message: string,
 *   details: string,
 *   stack?: string,
 * }>} handle `stack` is only passed in development.
 */
export function ErrorPage(handle) {
  return () => {
    const { message, details, stack } = handle.props;
    return (
      <main className="container mx-auto p-4 pt-16">
        <h1>{message}</h1>
        <p>{details}</p>
        {stack ? (
          <pre className="w-full overflow-x-auto p-4">
            <code>{stack}</code>
          </pre>
        ) : null}
      </main>
    );
  };
}

/** The 404 page (React Router: an unmatched URL in the ErrorBoundary). */
export function NotFoundPage() {
  return () => (
    <ErrorPage message="404" details="The requested page could not be found." />
  );
}
