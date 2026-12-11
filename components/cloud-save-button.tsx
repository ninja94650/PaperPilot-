"use client";

import { CLOUD_DOCUMENTS_DISABLED_MESSAGE } from "@/lib/cloud-security";

export default function CloudSaveButton({ files }: { files: File[] }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <button className="clear-button" type="button" disabled title="Cloud saving is temporarily disabled">
        Save to cloud
      </button>
      <small role="status" style={{ color: "#92400E" }}>
        {files.length ? CLOUD_DOCUMENTS_DISABLED_MESSAGE : "Add a document before saving."}
      </small>
    </div>
  );
}
