import { useState } from "react";

// One sample (Input or Output) with a Copy button. `text` is copied exactly as the API sent it.
export default function SampleBox({ label, text }) {
  const [status, setStatus] = useState("idle"); // idle | copied | failed

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
    setTimeout(() => setStatus("idle"), 1500);
  }

  return (
    <div className="sample-box">
      <div className="sample-box-title">
        <span>{label}</span>
        <button type="button" className="copy-btn" onClick={copy}>
          {status === "copied" ? "Copied!" : status === "failed" ? "Copy failed" : "Copy"}
        </button>
      </div>
      <pre>{text}</pre>
    </div>
  );
}
