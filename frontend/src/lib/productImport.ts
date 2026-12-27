import { invokeFunction } from '@/lib/teamFunction';

export interface ImportItem { line: number; name: string; action: 'create' | 'update' | 'error'; slug?: string; messages: string[] }
export interface ImportResult { saved: boolean; rows: number; create: number; update: number; error: number; items: ImportItem[] }

export const importProducts = (action: 'preview' | 'apply', fileName: string, fileBase64: string) =>
  invokeFunction<ImportResult>('product-import', { action, file_name: fileName, file_base64: fileBase64 });

export const TEMPLATE_COLUMNS = ['Name', 'SKU', 'Price', 'Compare price', 'Cost price', 'Stock', 'Status', 'Categories', 'Brand', 'Short description', 'Image URL'];
export const TEMPLATE_ROWS = [
  { Name: 'Portable Stool', SKU: 'STOOL-1', Price: 1500, 'Compare price': 1800, 'Cost price': 900, Stock: 20, Status: 'Active', Categories: 'Stools; Camping', Brand: '', 'Short description': 'Folds flat', 'Image URL': 'https://example.com/stool.jpg' },
];

export const ACTION_LABEL: Record<ImportItem['action'], string> = { create: 'New', update: 'Update', error: 'Problem' };

/** Rows worth showing first: problems, then everything with a note. */
export const attention = (items: ImportItem[]) => items.filter((i) => i.action === 'error' || i.messages.length > 0);
