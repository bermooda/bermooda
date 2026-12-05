/**
 * Horizontal rule above the footer.
 */
export default function EmailSeparator() {
  return () => (
    <hr
      className="dark-mode-border"
      style="width:100%;border:none;border-top:1px solid #eaeaea;margin-bottom:1.5rem;margin-top:1.5rem;border-color:rgb(241,245,249)"
    />
  );
}
