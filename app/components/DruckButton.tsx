"use client";

type DruckButtonProps = {
  text?: string;
};

export default function DruckButton({
  text = "Lieferschein drucken",
}: DruckButtonProps) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-xl bg-blue-600 px-5 py-3 font-bold text-white transition hover:bg-blue-700"
    >
      🖨️ {text}
    </button>
  );
}