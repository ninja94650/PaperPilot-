export type ToolId = "annotate" | "sign" | "watermark" | "page-numbers" | "compress" | "rotate" | "split" | "extract" | "delete-pages" | "reorder";
export interface WorkspaceDocument { id:string; name:string; size:number; mimeType:string; file?:File; blobUrl?:string; pageCount?:number; createdAt:number; updatedAt:number; status:"ready"|"processing"|"saving"|"error"; }
