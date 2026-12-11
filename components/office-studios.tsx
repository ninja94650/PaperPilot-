"use client";

import React from "react";
import OfficeDocumentStudio from "./office-document-studio";
import {
  FileText,
  Star,
  Trash2,
  ShieldCheck
} from "lucide-react";
import { StudioView, WorkspaceDocument } from "@/lib/types";
import PictureEditor from "./picture-editor";

interface StudioProps {
  view: StudioView;
  initialFile?: File;
  documents: WorkspaceDocument[];
  onOpenEditor: (docId?: string) => void;
  onImportFiles: (files: FileList | File[]) => void;
  onDeleteDoc: (docId: string) => void;
  onToggleStar: (docId: string) => void;
}

export default function OfficeStudios({
  view,
  initialFile,
  documents,
  onOpenEditor,
  onImportFiles,
  onDeleteDoc,
  onToggleStar,
}: StudioProps) {
  if (view === "image-studio") return <PictureEditor initialFile={initialFile} onExported={(file) => onImportFiles([file])} />;

  if (view === "word-studio") return <OfficeDocumentStudio kind="word" initialFile={initialFile} onExported={(file) => onImportFiles([file])} />;

  if (view === "presentation-studio") return <OfficeDocumentStudio kind="presentation" initialFile={initialFile} onExported={(file) => onImportFiles([file])} />;

  if (view === "shared") {
    return (
      <div className="studio-container">
        <div className="studio-header-row">
          <div>
            <h2 className="studio-title">Shared Documents & Collaboration</h2>
            <p className="studio-sub">
              Secure sharing is unavailable until server-side share sessions, access controls and expiry enforcement are implemented.
            </p>
          </div>
        </div>
        <div className="shared-link-generator-card" role="status">
          <div className="generator-header">
            <ShieldCheck size={18} />
            <b>Secure sharing is not enabled</b>
          </div>
          <p>
            PaperPilot does not currently create public share links. Your documents remain in this workspace; no placeholder URL is generated or copied.
          </p>
        </div>
      </div>
    );
  }

  const filtered = documents.filter((d) => {
    if (view === "starred") return d.isStarred;
    return true;
  });

  return (
    <div className="studio-container">
      <div className="studio-header-row">
        <div>
          <h2 className="studio-title">
            {view === "starred" ? "Starred Documents" : view === "recent" ? "Recent Documents" : "All Documents"}
          </h2>
          <p className="studio-sub">
            {view === "starred"
              ? "Important documents pinned for fast access."
              : "Complete inventory of documents in your local session and cloud library."}
          </p>
        </div>
      </div>

      <div className="docs-table-card">
        {filtered.length === 0 ? (
          <div className="empty-table-state">
            <FileText size={36} />
            <p>No documents found in this view.</p>
          </div>
        ) : (
          <div className="docs-table">
            <div className="table-header-row">
              <span className="col-name">Name</span>
              <span className="col-size">Size</span>
              <span className="col-type">Format</span>
              <span className="col-updated">Last Modified</span>
              <span className="col-actions">Actions</span>
            </div>
            {filtered.map((d) => (
              <div key={d.id} className="table-data-row">
                <div className="col-name file-name-cell" onClick={() => onOpenEditor(d.id)}>
                  <FileText size={16} className="file-cell-icon" />
                  <span className="file-name-text">{d.name}</span>
                </div>
                <span className="col-size">{(d.size / 1024).toFixed(0)} KB</span>
                <span className="col-type">{d.mimeType.split("/")[1] || "pdf"}</span>
                <span className="col-updated">
                  {new Date(d.updatedAt).toLocaleDateString()} {new Date(d.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
                <div className="col-actions row-actions-cell">
                  <button
                    type="button"
                    onClick={() => onToggleStar(d.id)}
                    className={`table-action-btn ${d.isStarred ? "starred" : ""}`}
                    title={d.isStarred ? "Unstar" : "Star"}
                  >
                    <Star size={14} fill={d.isStarred ? "currentColor" : "none"} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenEditor(d.id)}
                    className="table-action-btn open-cta"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteDoc(d.id)}
                    className="table-action-btn danger"
                    title="Delete"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
