/** Why something couldn't be done. */
export default function Problem({ text }: { text: string | null }) {
  return (
    text && (
      <p role="alert" className="m-0 text-red-700 dark:text-red-400">
        {text}
      </p>
    )
  );
}
