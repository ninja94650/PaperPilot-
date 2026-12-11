"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Sidebar from "./sidebar";
import TopNav from "./top-nav";
import DashboardBento from "./dashboard-bento";
import DocumentEditor from "./document-editor";
import MergeStudio from "./merge-studio";
import CompressorStudio from "./compressor-studio";
import OfficeStudios from "./office-studios";
import CommandPalette from "./command-palette";
import { ThemeProvider } from "./theme-provider";
import {
  WorkspaceDocument,
  StudioView,
  ToolId,
  NotificationItem,
} from "@/lib/types";
import {
  saveAutosaveSession,
  loadAutosaveSession,
  clearAutosaveSession,
  formatRelativeTime
} from "@/lib/autosave";
import { getPdfInfo } from "@/lib/pdf-tools";
import { createClient } from "@/lib/supabase/client";
import { CLOUD_DOCUMENTS_DISABLED_MESSAGE } from "@/lib/cloud-security";

export default function Dashboard() {
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);
  const [currentView, setCurrentView] = useState<StudioView>("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [pendingStudioFile, setPendingStudioFile] = useState<File | undefined>(undefined);
  const [editorInitialTool, setEditorInitialTool] = useState<ToolId | undefined>(undefined);
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [autosaveTimestamp, setAutosaveTimestamp] = useState<number>(Date.now());
  const [autosaveStatus, setAutosaveStatus] = useState<string>("Ready");
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isSavingCloud, setIsSavingCloud] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([
    {
      id: "initial-welcome",
      title: "Welcome to PaperPilot",
      message: "Your private, browser-first document workspace is ready.",
      timestamp: Date.now(),
      read: false,
      type: "info",
    },
  ]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const autosaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const activeBlobUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const currentUrls = new Set(documents.map((doc) => doc.blobUrl).filter((url): url is string => Boolean(url)));
    activeBlobUrlsRef.current.forEach((url) => {
      if (!currentUrls.has(url)) URL.revokeObjectURL(url);
    });
    activeBlobUrlsRef.current = currentUrls;
  }, [documents]);

  useEffect(() => () => {
    activeBlobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    if (autosaveTimeoutRef.current) clearTimeout(autosaveTimeoutRef.current);
  }, []);

  // Check Supabase session on mount
  useEffect(() => {
    try {
      const supabase = createClient();
      supabase.auth.getUser().then(({ data: { user } }) => {
        if (user?.email) {
          setUserEmail(user.email);
        }
      }).catch(() => {});
    } catch {}
  }, []);

  // Restore autosaved draft session
  useEffect(() => {
    loadAutosaveSession().then((session) => {
      if (session && session.documents.length > 0) {
        setDocuments(session.documents);
        setAutosaveTimestamp(session.timestamp);
        setAutosaveStatus(`Restored draft (${formatRelativeTime(session.timestamp)})`);
        setNotifications((prev) => [
          {
            id: crypto.randomUUID(),
            title: "Draft Restored",
            message: `Loaded ${session.documents.length} document(s) from your previous session.`,
            timestamp: Date.now(),
            read: false,
            type: "success",
          },
          ...prev,
        ]);
      }
    });
  }, []);

  // Periodic autosave trigger
  const triggerAutosave = useCallback(
    (docsToSave: WorkspaceDocument[]) => {
      if (autosaveTimeoutRef.current) {
        clearTimeout(autosaveTimeoutRef.current);
      }
      setAutosaveStatus("Autosaving...");
      autosaveTimeoutRef.current = setTimeout(async () => {
        const now = Date.now();
        await saveAutosaveSession(
          docsToSave,
          editingDocId || docsToSave[0]?.id || "",
          currentView,
          ["merge", "split", "compress"]
        );
        setAutosaveTimestamp(now);
        setAutosaveStatus(`Autosaved ${formatRelativeTime(now)}`);
      }, 1200);
    },
    [editingDocId, currentView]
  );

  // Update relative autosave label every 30s
  useEffect(() => {
    const timer = setInterval(() => {
      if (autosaveTimestamp) {
        setAutosaveStatus(`Autosaved ${formatRelativeTime(autosaveTimestamp)}`);
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [autosaveTimestamp]);

  // Handle file imports
  async function handleImportFiles(incoming: FileList | File[]) {
    const filesArray = Array.from(incoming);
    if (filesArray.length === 1) {
      const extension = filesArray[0].name.toLowerCase().split(".").pop();
      if (extension === "doc" || extension === "ppt") {
        alert("Legacy .doc and .ppt files are not supported. PaperPilot currently edits .docx and .pptx packages in their matching studios; it does not convert legacy Office formats to PDF.");
        return;
      }
    }
    if (filesArray.length === 1) {
      const extension = filesArray[0].name.toLowerCase().split(".").pop();
      if (extension === "docx") { setPendingStudioFile(filesArray[0]); setCurrentView("word-studio"); }
      if (extension === "pptx") { setPendingStudioFile(filesArray[0]); setCurrentView("presentation-studio"); }
    }
    const newDocs: WorkspaceDocument[] = [];

    for (const file of filesArray) {
      const id = crypto.randomUUID();
      const blobUrl = URL.createObjectURL(file);
      let pageCount = 1;

      if (file.type === "application/pdf" || file.name.endsWith(".pdf")) {
        try {
          const info = await getPdfInfo(file);
          pageCount = info.pageCount;
        } catch {}
      }

      newDocs.push({
        id,
        name: file.name,
        size: file.size,
        mimeType: file.type || "application/octet-stream",
        file,
        blobUrl,
        pageCount,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        status: "ready",
        isStarred: false,
      });
    }

    setDocuments((prev) => {
      const merged = [...newDocs, ...prev];
      triggerAutosave(merged);
      return merged;
    });

    setNotifications((prev) => [
      {
        id: crypto.randomUUID(),
        title: "Files Added",
        message: `${newDocs.length} file(s) imported to local workspace.`,
        timestamp: Date.now(),
        read: false,
        type: "success",
      },
      ...prev,
    ]);
  }

  function handleDeleteDocument(docId: string) {
    setDocuments((prev) => {
      const filtered = prev.filter((d) => d.id !== docId);
      triggerAutosave(filtered);
      return filtered;
    });
    if (editingDocId === docId) {
      setEditingDocId(null);
    }
  }

  function handleToggleStar(docId: string) {
    setDocuments((prev) => {
      const updated = prev.map((d) =>
        d.id === docId ? { ...d, isStarred: !d.isStarred } : d
      );
      triggerAutosave(updated);
      return updated;
    });
  }

  function handleUpdateDocument(docId: string, nextFile: File, nextBlobUrl: string) {
    setDocuments((prev) => {
      const updated = prev.map((d) =>
        d.id === docId
          ? {
              ...d,
              file: nextFile,
              blobUrl: nextBlobUrl,
              size: nextFile.size,
              updatedAt: Date.now(),
            }
          : d
      );
      triggerAutosave(updated);
      return updated;
    });
  }

  function handleOpenEditor(docId?: string, initialTool?: ToolId) {
    const targetId = docId || documents[0]?.id;
    if (!targetId) {
      fileInputRef.current?.click();
      return;
    }
    const target = documents.find((document) => document.id === targetId);
    const extension = target?.name.toLowerCase().split(".").pop();
    if (target?.file && extension === "docx") {
      setPendingStudioFile(target.file);
      setEditingDocId(null);
      setCurrentView("word-studio");
      return;
    }
    if (target?.file && extension === "pptx") {
      setPendingStudioFile(target.file);
      setEditingDocId(null);
      setCurrentView("presentation-studio");
      return;
    }
    if (target?.file && ["png", "jpg", "jpeg", "webp"].includes(extension || "")) {
      setPendingStudioFile(target.file);
      setEditingDocId(null);
      setCurrentView("image-studio");
      return;
    }
    setEditingDocId(targetId);
    setEditorInitialTool(initialTool);
  }

  function handleSelectTool(toolId: ToolId) {
    if (toolId === "merge") {
      setCurrentView("pdf-tools");
    } else if (toolId === "compress") {
      setCurrentView("compressor");
    } else if (toolId === "convert-images") {
      setCurrentView("image-studio");
    } else if (toolId === "word-to-pdf" || toolId === "ppt-to-pdf") {
      alert("Office-to-PDF conversion is not available yet. Word Studio and Presentation Studio currently edit supported DOCX/PPTX packages; they do not convert files to PDF.");
    } else {
      handleOpenEditor(undefined, toolId);
    }
  }

  // Cloud save stays paused until server-side quarantine, scanning and clean promotion are live.
  // Browser clients must never write directly to the clean bucket or mark an asset ready.
  async function handleSaveToCloud(_targetFile?: File): Promise<void> {
    alert(CLOUD_DOCUMENTS_DISABLED_MESSAGE);
  }

  const storageUsedBytes = documents.reduce((sum, d) => sum + d.size, 0);
  const starredCount = documents.filter((d) => d.isStarred).length;
  const activeEditorDoc = documents.find((d) => d.id === editingDocId);

  return (
    <ThemeProvider>
      <div className="saas-app-wrapper">
        <input
          type="file"
          ref={fileInputRef}
          className="sr-only"
          multiple
          accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.webp"
          onChange={(e) => e.target.files && handleImportFiles(e.target.files)}
        />

        {/* Left Collapsible Sidebar */}
        <Sidebar
          currentView={currentView}
          onViewChange={setCurrentView}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          documentCount={documents.length}
          starredCount={starredCount}
          userEmail={userEmail}
          storageUsedBytes={storageUsedBytes}
          onSignOut={async () => {
            try {
              const supabase = createClient();
              await supabase.auth.signOut();
              setUserEmail(null);
            } catch {}
          }}
        />

        {/* Main Workspace Frame */}
        <div className="saas-main-viewport">
          {/* Top Navigation Bar */}
          <TopNav
            currentView={currentView}
            onOpenSearch={() => setIsCommandOpen(true)}
            onTriggerUpload={() => fileInputRef.current?.click()}
            autosaveStatus={autosaveStatus}
            notifications={notifications}
            onClearNotifications={() => setNotifications([])}
            userEmail={userEmail}
            onSignOut={async () => {
              try {
                const supabase = createClient();
                await supabase.auth.signOut();
                setUserEmail(null);
              } catch {}
            }}
          />

          {/* Dynamic Content Views */}
          <div className="saas-content-area">
            {currentView === "dashboard" && (
              <DashboardBento
                documents={documents}
                onImportFiles={handleImportFiles}
                onOpenEditor={handleOpenEditor}
                onDeleteDocument={handleDeleteDocument}
                onToggleStar={handleToggleStar}
                onSelectTool={handleSelectTool}
                storageUsedBytes={storageUsedBytes}
                isSavingCloud={isSavingCloud}
                onSaveToCloud={() => handleSaveToCloud()}
                userEmail={userEmail}
              />
            )}

            {currentView === "pdf-tools" && (
              <MergeStudio
                onMergeComplete={(merged) => {
                  handleImportFiles([merged]);
                  setNotifications((prev) => [
                    {
                      id: crypto.randomUUID(),
                      title: "Merge Succeeded",
                      message: `${merged.name} created and added to workspace.`,
                      timestamp: Date.now(),
                      read: false,
                      type: "success",
                    },
                    ...prev,
                  ]);
                }}
                onSaveToCloud={handleSaveToCloud}
              />
            )}

            {currentView === "compressor" && (
              <CompressorStudio
                onOptimized={(file) => {
                  handleImportFiles([file]);
                  setNotifications((prev) => [
                    {
                      id: crypto.randomUUID(),
                      title: "PDF Compressed",
                      message: `Optimized copy of ${file.name} saved to workspace.`,
                      timestamp: Date.now(),
                      read: false,
                      type: "success",
                    },
                    ...prev,
                  ]);
                }}
                onSaveToCloud={handleSaveToCloud}
              />
            )}

            {(currentView === "all-documents" ||
              currentView === "recent" ||
              currentView === "starred" ||
              currentView === "word-studio" ||
              currentView === "presentation-studio" ||
              currentView === "image-studio" ||
              currentView === "shared") && (
              <OfficeStudios
                view={currentView}
                initialFile={pendingStudioFile}
                documents={documents}
                onOpenEditor={handleOpenEditor}
                onImportFiles={handleImportFiles}
                onDeleteDoc={handleDeleteDocument}
                onToggleStar={handleToggleStar}
              />
            )}
          </div>
        </div>

        {/* Global Command Palette (⌘K) */}
        <CommandPalette
          isOpen={isCommandOpen}
          onClose={() => setIsCommandOpen(false)}
          onSelectTool={handleSelectTool}
          onSelectView={setCurrentView}
          onTriggerUpload={() => fileInputRef.current?.click()}
        />

        {/* Full Interactive Document Editor Modal */}
        {activeEditorDoc && (
          <DocumentEditor
            document={activeEditorDoc}
            onClose={() => setEditingDocId(null)}
            onUpdateDocument={handleUpdateDocument}
            autosaveStatus={autosaveStatus}
            onSaveToCloud={handleSaveToCloud}
            initialTool={editorInitialTool}
          />
        )}
      </div>
    </ThemeProvider>
  );
}
