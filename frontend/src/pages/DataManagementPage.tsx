import React, { useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  RotateCcw,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import {
  DatasetImportResponse,
  generateSyntheticDataset,
  getExportDatasetCsvUrl,
  importDatasetCsv,
} from '../services/datasetService';
import {
  AnimatedButton,
  AnimatedCard,
  AnimatedCounter,
  FloatingElement,
} from '../components/motion/MotionPrimitives';
import { CsvPreviewResult } from '../types/market';
import { parseAndValidateCsvFile } from '../utils/csvParser';
import { formatFileSize, formatIndianNumber } from '../utils/formatters';

interface DataManagementPageProps {
  onPreviewChange?: (preview: CsvPreviewResult | null) => void;
  shareCsvWithAi?: boolean;
  onToggleShareCsvWithAi?: (share: boolean) => void;
  activeDatasetId?: string;
  onActivateDataset?: (datasetId: string, label: string) => void;
}

export const DataManagementPage: React.FC<DataManagementPageProps> = ({
  onPreviewChange,
  shareCsvWithAi = false,
  onToggleShareCsvWithAi,
  activeDatasetId = 'bundled',
  onActivateDataset,
}) => {
  const prefersReduced = useReducedMotion();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<CsvPreviewResult | null>(null);
  const [rawCsvText, setRawCsvText] = useState<string>('');
  const [priceUnit, setPriceUnit] = useState<'quintal' | 'per_kg' | 'per_tonne'>('quintal');
  const [arrivalUnit, setArrivalUnit] = useState<'quintal' | 'tonnes' | 'kg'>('quintal');
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<DatasetImportResponse | null>(null);
  const [synSeed, setSynSeed] = useState<string>('42');
  const [synGenerating, setSynGenerating] = useState(false);
  const [synMeta, setSynMeta] = useState<Record<string, unknown> | null>(null);

  const handleGenerateSynthetic = async () => {
    const seedNum = Number(synSeed) || 42;
    setSynGenerating(true);
    setError(null);
    try {
      const res = await generateSyntheticDataset(seedNum);
      setSynMeta(res.metadata);
      onActivateDataset?.('synthetic', `Reproducible Synthetic Dataset (Seed ${seedNum})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Synthetic dataset generation failed.');
    } finally {
      setSynGenerating(false);
    }
  };

  const handleFile = async (file: File) => {
    setIsParsing(true);
    setError(null);
    setImportResult(null);
    const outcome = await parseAndValidateCsvFile(file);
    if (outcome.ok) {
      try {
        setRawCsvText(await file.text());
      } catch {
        setRawCsvText('');
      }
    }
    setIsParsing(false);

    if (!outcome.ok) {
      setError(outcome.error);
      setPreview(null);
      onPreviewChange?.(null);
      return;
    }
    setPreview(outcome.data);
    onPreviewChange?.(outcome.data);
  };

  const handleImportToBackend = async () => {
    if (!preview || !rawCsvText) return;
    setIsImporting(true);
    setError(null);
    try {
      const res = await importDatasetCsv({
        file_name: preview.fileName,
        csv_text: rawCsvText,
        price_unit: priceUnit,
        arrival_unit: arrivalUnit,
      });
      setImportResult(res);
      onActivateDataset?.(res.dataset_id, `${res.name} (${res.accepted_rows} rows)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backend CSV import failed.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handleLoadBundledSample = async () => {
    setIsParsing(true);
    setError(null);
    try {
      const sampleText = [
        'date,commodity,market,modal_price_rs_per_q,arrivals_q,demand_q,notes',
        '2026-06-01,Tomato,Davanagere,2030,1150,1000,"Morning auction, Grade A"',
        '2026-06-02,Tomato,Davanagere,2100,1180,1000,"Steady local arrivals"',
        '2026-06-03,Tomato,Davanagere,2075,,1000,"Missing arrivals cell example"',
        '2026-06-04,Tomato,Bengaluru,2545,860,1000,"High retail demand"',
        '2026-06-04,Tomato,Bengaluru,2545,860,1000,"High retail demand"',
        '2026-06-05,Tomato,Mysuru,2320,1000,1000,"Balanced arrivals"',
        '2026-06-06,Onion,Davanagere,1700,1250,1000,"Dry cured lots"',
        '2026-06-07,Onion,Bengaluru,1850,910,1000,"Good quality bulbs"',
        '2026-06-08,Onion,Mysuru,1920,1050,1000,""',
        '2026-06-09,Tomato,Davanagere,2210,1200,1000,"Afternoon lot cleared"',
        '2026-06-10,Onion,Davanagere,1835,1250,1000,"Standard mandi grade"',
        '2026-06-11,Tomato,Bengaluru,2695,860,1000,"Strong wholesale bidding"',
      ].join('\n');
      const sampleFile = new File([sampleText], 'sample.csv', {
        type: 'text/csv',
      });
      await handleFile(sampleFile);
    } finally {
      setIsParsing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Privacy & Demo Data Notice */}
      <AnimatedCard
        index={0}
        hoverLift={false}
        className="card-surface flex flex-wrap items-center justify-between gap-3 border-[#FFE2AD] bg-[#FFF8ED] p-4 sm:p-5"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFE2AD]/80 text-[#B87520]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#192C22]">
              Local-Only CSV Validation &amp; Preview
            </h2>
            <p className="mt-0.5 text-xs text-[#192C22]/80">
              Files are parsed strictly in browser memory using Papa Parse and
              are never uploaded. Previewing a CSV never silently replaces the
              dashboard demo dataset.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AnimatedButton
            type="button"
            onClick={handleLoadBundledSample}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#174D35] px-4 py-2 text-xs font-semibold text-white hover:bg-[#103D29]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#FFE2AD]" />
            Preview sample.csv
          </AnimatedButton>
          <a
            href="./sample.csv"
            download="sample.csv"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#192C22]/15 bg-white px-4 py-2 text-xs font-semibold text-[#192C22] hover:bg-[#F7F9F5]"
          >
            <Download className="h-3.5 w-3.5" />
            Download sample.csv
          </a>
          {activeDatasetId !== 'bundled' && (
            <button
              type="button"
              onClick={() => {
                setImportResult(null);
                onActivateDataset?.('bundled', 'Karnataka 2023–2024 Historical Dataset');
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DC5B52]/30 bg-white px-4 py-2 text-xs font-semibold text-[#DC5B52] hover:bg-[#FEF1F0]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Bundled Dataset
            </button>
          )}
        </div>
      </AnimatedCard>

      {/* Reproducible Synthetic Dataset Generator (Seeded) */}
      <div className="card-surface flex flex-wrap items-center justify-between gap-3 border-[#C6E6D0] bg-[#EEF7F1]/55 p-4 text-xs">
        <div>
          <h3 className="text-sm font-bold text-[#192C22]">
            Reproducible Synthetic Dataset Generator (2024–2025)
          </h3>
          <p className="mt-0.5 text-[#65756B]">
            Generates 2 years of seeded daily Tomato &amp; Onion data (Davangere, Chikkamagalore, Mysore Bandipalya) with ~3% missing values &amp; ≤3-day forward-fill.
          </p>
          {synMeta && (
            <p className="mt-1 font-semibold text-[#174D35]">
              Generated {String(synMeta.total_rows)} rows (Seed {String(synMeta.seed)}, Imputed {String(synMeta.imputed_values ?? 0)}, Excluded {String(synMeta.excluded_rows ?? 0)}).
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 font-semibold text-[#192C22]">
            Seed:
            <input
              type="number"
              value={synSeed}
              onChange={(e) => setSynSeed(e.target.value)}
              className="h-9 w-20 rounded-full border border-[#192C22]/15 bg-white px-3 text-xs font-bold tabular-nums"
            />
          </label>
          <AnimatedButton
            type="button"
            onClick={handleGenerateSynthetic}
            disabled={synGenerating}
            className="rounded-full bg-[#174D35] px-4 py-2 text-xs font-semibold text-white hover:bg-[#103D29] disabled:opacity-60"
          >
            {synGenerating ? 'Generating...' : 'Generate & Use Synthetic'}
          </AnimatedButton>
        </div>
      </div>

      {/* Unit Standardization & Sample Datasets Strip */}
      <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 font-semibold text-[#192C22]">
            Price Unit:
            <select
              value={priceUnit}
              onChange={(e) => setPriceUnit(e.target.value as 'quintal' | 'per_kg' | 'per_tonne')}
              className="rounded-full border border-[#192C22]/15 bg-[#F7F9F5] px-3 py-1 font-medium"
            >
              <option value="quintal">₹ / quintal (standard)</option>
              <option value="per_kg">₹ / kg (×100)</option>
              <option value="per_tonne">₹ / tonne (÷10)</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5 font-semibold text-[#192C22]">
            Arrival Unit:
            <select
              value={arrivalUnit}
              onChange={(e) => setArrivalUnit(e.target.value as 'quintal' | 'tonnes' | 'kg')}
              className="rounded-full border border-[#192C22]/15 bg-[#F7F9F5] px-3 py-1 font-medium"
            >
              <option value="quintal">quintals (standard)</option>
              <option value="tonnes">tonnes (×10)</option>
              <option value="kg">kg (÷100)</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#65756B]">Test Samples:</span>
          {[
            ['valid_agricultural_data.csv', 'Valid CSV'],
            ['missing_values_example.csv', 'Missing Values'],
            ['duplicate_records_example.csv', 'Duplicates'],
            ['unit_conversion_example.csv', 'Unit Conversion'],
          ].map(([file, label]) => (
            <a
              key={file}
              href={`./samples/${file}`}
              download={file}
              className="rounded-full border border-[#192C22]/12 bg-[#F7F9F5] px-2.5 py-1 text-[11px] font-semibold text-[#174D35] hover:bg-[#EEF7F1]"
            >
              {label}
            </a>
          ))}
        </div>
      </div>

      {/* Illustrated Drop Zone */}
      <AnimatedCard index={1} hoverLift={false}>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`card-surface relative flex flex-col items-center justify-center overflow-hidden border-2 border-dashed p-8 text-center transition-colors ${
            isDragging
              ? 'border-[#174D35] bg-[#EEF7F1]'
              : 'border-[#192C22]/20 bg-white hover:border-[#247A4B]/60'
          }`}
        >
          <FloatingElement duration={4.5} yOffset={6}>
            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FFF8ED] text-[#B87520] shadow-xs ring-1 ring-[#FFE2AD]">
              <UploadCloud className="h-8 w-8" strokeWidth={1.75} />
              <span className="absolute -right-2 -bottom-1 rounded-md bg-[#174D35] px-1.5 py-0.5 text-[9px] font-bold text-[#FFE2AD]">
                .CSV
              </span>
            </div>
          </FloatingElement>

          <h3 className="mt-4 text-base font-bold text-[#192C22]">
            Drop a CSV file here, or browse from disk
          </h3>
          <p className="mt-1 max-w-md text-xs text-[#65756B]">
            Supports quoted cells and skips empty lines. Maximum size 5 MB.
            Rejects non-CSV extensions, malformed quotes, blank/duplicate
            headers, inconsistent row widths, and empty datasets.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileInputChange}
            aria-label="Browse CSV files"
            className="sr-only"
          />

          <AnimatedButton
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isParsing}
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#174D35] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#103D29] disabled:opacity-60"
          >
            {isParsing ? 'Validating CSV...' : 'Browse files'}
          </AnimatedButton>

          {isParsing && (
            <div className="mt-4 h-1.5 w-48 overflow-hidden rounded-full bg-[#E2EBE4]">
              <motion.div
                className="h-full bg-[#247A4B]"
                initial={{ width: '10%' }}
                animate={{ width: '90%' }}
                transition={{ duration: 0.5 }}
              />
            </div>
          )}
        </div>
      </AnimatedCard>

      {/* Validation Error State */}
      <AnimatePresence>
        {error && (
          <motion.div
            role="alert"
            initial={prefersReduced ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
            className="card-surface flex flex-wrap items-center justify-between gap-3 border-[#F7C6C2] bg-[#FEF1F0] p-4"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC5B52]" />
              <div>
                <p className="text-sm font-bold text-[#DC5B52]">
                  CSV Validation Failed
                </p>
                <p className="mt-0.5 text-xs text-[#192C22]">{error}</p>
              </div>
            </div>
            <AnimatedButton
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-[#192C22] shadow-xs hover:bg-[#F7F9F5]"
            >
              Choose another file
            </AnimatedButton>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Preview Summary & Table */}
      <AnimatePresence>
        {preview && (
          <motion.section
            aria-label="CSV validation summary"
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">
              <AnimatedCard index={0} className="card-surface p-4">
                <p className="text-xs text-[#65756B]">Filename</p>
                <p className="mt-1 truncate text-sm font-bold text-[#192C22]">
                  {preview.fileName}
                </p>
                <p className="mt-0.5 text-[11px] text-[#65756B]">
                  {formatFileSize(preview.fileSizeBytes)}
                </p>
              </AnimatedCard>

              <AnimatedCard index={1} className="card-surface p-4">
                <p className="text-xs text-[#65756B]">Total Data Rows</p>
                <p className="mt-1 text-xl font-bold text-[#192C22] tabular-nums">
                  <AnimatedCounter
                    value={preview.totalDataRows}
                    format={(n) => formatIndianNumber(n, 0)}
                  />
                </p>
                <p className="mt-0.5 text-[11px] text-[#65756B]">
                  Excluding header row
                </p>
              </AnimatedCard>

              <AnimatedCard index={2} className="card-surface p-4">
                <p className="text-xs text-[#65756B]">Missing Cells</p>
                <p className="mt-1 text-xl font-bold text-[#192C22] tabular-nums">
                  <AnimatedCounter
                    value={preview.missingCellCount}
                    format={(n) => formatIndianNumber(n, 0)}
                  />
                </p>
                <p className="mt-0.5 text-[11px] text-[#65756B]">
                  Blank values in rows
                </p>
              </AnimatedCard>

              <AnimatedCard index={3} className="card-surface p-4">
                <p className="text-xs text-[#65756B]">Repeated Rows</p>
                <p className="mt-1 text-xl font-bold text-[#192C22] tabular-nums">
                  <AnimatedCounter
                    value={preview.duplicateRowCount}
                    format={(n) => formatIndianNumber(n, 0)}
                  />
                </p>
                <p className="mt-0.5 text-[11px] text-[#65756B]">
                  Beyond first occurrence
                </p>
              </AnimatedCard>

              <AnimatedCard
                index={4}
                className="card-surface col-span-2 p-4 lg:col-span-1"
              >
                <p className="text-xs text-[#65756B]">Validation Status</p>
                <div className="mt-1.5">
                  {preview.status === 'Passed' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF7F1] px-3 py-1 text-xs font-bold text-[#174D35]">
                      <CheckCircle2 className="h-4 w-4" />
                      Passed
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF8ED] px-3 py-1 text-xs font-bold text-[#B87520]">
                      <AlertCircle className="h-4 w-4" />
                      Review
                    </span>
                  )}
                </div>
                {preview.issues.length > 0 && (
                  <p className="mt-1 text-[11px] text-[#B87520]">
                    {preview.issues.join(' · ')}
                  </p>
                )}
              </AnimatedCard>
            </div>

            <div className="card-surface overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#192C22]/8 px-5 py-3.5">
                <h3 className="text-sm font-bold text-[#192C22]">
                  First {preview.previewRows.length} Data Rows Preview
                </h3>
                <div className="flex flex-wrap items-center gap-3">
                  {onToggleShareCsvWithAi && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#174D35]">
                      <input
                        type="checkbox"
                        checked={shareCsvWithAi}
                        onChange={(e) =>
                          onToggleShareCsvWithAi(e.target.checked)
                        }
                        className="h-3.5 w-3.5 rounded border-[#174D35] accent-[#174D35]"
                      />
                      Share summary with AgriPulse Assistant
                    </label>
                  )}
                  <span className="text-xs text-[#65756B]">
                    {preview.headers.length} columns
                  </span>
                  <AnimatedButton
                    type="button"
                    onClick={handleImportToBackend}
                    disabled={isImporting}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#174D35] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#103D29] disabled:opacity-60"
                  >
                    <Database className="h-3.5 w-3.5 text-[#FFE2AD]" />
                    {isImporting ? 'Normalizing & Storing...' : 'Import & Use Dataset'}
                  </AnimatedButton>
                </div>
              </div>
              <div className="max-h-96 overflow-auto">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-[#F7F9F5] text-[#192C22] shadow-2xs">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold text-[#65756B]">
                        #
                      </th>
                      {preview.headers.map((header) => (
                        <th key={header} className="px-4 py-2.5 font-semibold">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#192C22]/6">
                    {preview.previewRows.map((row, rIdx) => {
                      const hasMissing = row.some((c) => c.trim() === '');
                      return (
                        <tr
                          key={rIdx}
                          className={
                            hasMissing
                              ? 'bg-[#FFF8ED]/55 hover:bg-[#FFF8ED]'
                              : 'hover:bg-[#F7F9F5]'
                          }
                        >
                          <td className="px-4 py-2.5 text-[#65756B] tabular-nums">
                            {rIdx + 1}
                          </td>
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="px-4 py-2.5 text-[#192C22]"
                            >
                              {cell.trim() === '' ? (
                                <span className="rounded-full bg-[#FEF1F0] px-2 py-0.5 text-[11px] font-semibold text-[#DC5B52]">
                                  Missing
                                </span>
                              ) : (
                                cell
                              )}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Backend SQLite Import & Data Quality Dashboard */}
      {importResult && (
        <div className="card-surface space-y-3 border-[#C6E6D0] bg-[#EEF7F1]/60 p-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="rounded-full bg-[#174D35] px-2.5 py-0.5 text-[11px] font-bold text-[#FFE2AD]">
                Active Dataset: {importResult.dataset_id}
              </span>
              <h3 className="mt-1.5 text-sm font-bold text-[#192C22]">
                Cleaned &amp; Normalized in SQLite ({importResult.accepted_rows} / {importResult.total_rows} rows accepted)
              </h3>
            </div>
            <a
              href={getExportDatasetCsvUrl(importResult.dataset_id)}
              download={`${importResult.dataset_id}_cleaned.csv`}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 font-semibold text-[#174D35] shadow-xs hover:bg-[#F5F8F5]"
            >
              <Download className="h-3.5 w-3.5" />
              Download Cleaned CSV
            </a>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            <div className="rounded-xl bg-white p-2.5">
              <p className="text-[#65756B]">Accepted</p>
              <p className="font-bold text-[#174D35]">{importResult.accepted_rows}</p>
            </div>
            <div className="rounded-xl bg-white p-2.5">
              <p className="text-[#65756B]">Rejected</p>
              <p className="font-bold text-[#DC5B52]">{importResult.rejected_rows}</p>
            </div>
            <div className="rounded-xl bg-white p-2.5">
              <p className="text-[#65756B]">Missing Arrivals (raw)</p>
              <p className="font-bold text-[#B87520]">{importResult.missing_values}</p>
              <p>Prices filled (≤3 days) · {importResult.imputed_prices ?? '—'}</p>
            </div>
            <div className="rounded-xl bg-white p-2.5">
              <p className="text-[#65756B]">Duplicates Removed</p>
              <p className="font-bold text-[#192C22]">{importResult.duplicate_rows}</p>
            </div>
            <div className="rounded-xl bg-white p-2.5">
              <p className="text-[#65756B]">Unit Conversions</p>
              <p className="font-bold text-[#174D35]">{importResult.unit_conversions}</p>
            </div>
            <div className="rounded-xl bg-white p-2.5">
              <p className="text-[#65756B]">Outliers Flagged</p>
              <p className="font-bold text-[#B87520]">{importResult.outlier_count}</p>
            </div>
            <div className="rounded-xl bg-white p-2.5">
              <p className="text-[#65756B]">Date Range</p>
              <p className="font-bold text-[#192C22]">
                {importResult.earliest_date} → {importResult.latest_date}
              </p>
            </div>
          </div>
          <p className="text-[#65756B]">
            <strong>Markets:</strong> {importResult.markets.join(', ')} ·{' '}
            <strong>Commodities:</strong> {importResult.commodities.join(', ')}
          </p>
        </div>
      )}
    </div>
  );
};
