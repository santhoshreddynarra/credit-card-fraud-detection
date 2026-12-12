import React, { useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Loader2,
  Play,
  Trash2,
  UploadCloud
} from 'lucide-react';
import {
  MAX_CSV_BYTES,
  generateCsvTemplateContent,
  parseCsvTextForBatch
} from '../../utils/csvHelper';
import ErrorAlert from '../common/ErrorAlert';
import StatusBadge from '../common/StatusBadge';

const formatFileSize = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const BatchCsvUpload = ({
  selectedModel,
  selectedModelDisplayName,
  onRunBatchPrediction,
  isSubmitting,
  onClearResults
}) => {
  const fileInputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const [fileMeta, setFileMeta] = useState(null);
  const [parsedState, setParsedState] = useState(null);
  const [fileError, setFileError] = useState(null);

  const handleDownloadTemplate = () => {
    const content = generateCsvTemplateContent();
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fraudshield_batch_template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const resetUpload = () => {
    setFileMeta(null);
    setParsedState(null);
    setFileError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (onClearResults) onClearResults();
  };

  const processSelectedFile = async (file) => {
    if (!file) return;
    if (onClearResults) onClearResults();
    setFileError(null);
    setParsedState(null);

    const isCsvName = file.name.toLowerCase().endsWith('.csv');
    if (!isCsvName) {
      setFileMeta(null);
      setFileError('Invalid file type. Please upload a .csv file.');
      return;
    }

    if (file.size === 0) {
      setFileMeta(null);
      setFileError('The selected CSV file is empty.');
      return;
    }

    if (file.size > MAX_CSV_BYTES) {
      setFileMeta(null);
      setFileError('CSV file exceeds maximum allowed size of 5 MB.');
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseCsvTextForBatch(text);
      setFileMeta({ name: file.name, sizeBytes: file.size });
      setParsedState(parsed);
      if (!parsed.isValid && parsed.fatalError) {
        setFileError(parsed.fatalError);
      }
    } catch (err) {
      setFileError(`Failed to read CSV file: ${err.message}`);
    }
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer?.files?.[0];
    processSelectedFile(file);
  };

  const handleStartBatch = () => {
    if (!parsedState?.isValid || !selectedModel || isSubmitting) return;
    onRunBatchPrediction({
      fileName: fileMeta?.name || 'batch_upload.csv',
      fileSizeBytes: fileMeta?.sizeBytes || 0,
      transactions: parsedState.transactions
    });
  };

  const previewRows = parsedState?.transactions?.slice(0, 5) || [];
  const visibleErrors = parsedState?.validationErrors?.slice(0, 20) || [];

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">CSV Batch Upload & Validation</h2>
          <p className="card-subtitle">
            Required columns: <code>Time</code>, <code>V1</code>&ndash;<code>V28</code>,{' '}
            <code>Amount</code>. <code>Class</code> is optional and excluded from inference.
          </p>
        </div>

        <button type="button" className="btn" onClick={handleDownloadTemplate}>
          <Download size={14} />
          <span>Download CSV Template</span>
        </button>
      </div>

      <div
        role="button"
        tabIndex={0}
        className={`dropzone${dragActive ? ' drag-active' : ''}`}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          style={{ display: 'none' }}
          onChange={(e) => processSelectedFile(e.target.files?.[0])}
        />
        <UploadCloud size={30} color="#2563eb" style={{ marginBottom: '0.5rem' }} />
        <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>
          Drag and drop a transaction CSV file here, or click to browse
        </div>
        <div className="kpi-note" style={{ marginTop: '0.25rem' }}>
          Max file size: 5 MB &bull; Max rows: 10,000 transactions
        </div>
      </div>

      {fileError ? (
        <div style={{ marginTop: '1rem' }}>
          <ErrorAlert message={fileError} />
        </div>
      ) : null}

      {fileMeta && parsedState ? (
        <div style={{ marginTop: '1rem' }}>
          <div className="toolbar-row" style={{ marginBottom: '0.85rem' }}>
            <div className="btn-group">
              <FileSpreadsheet size={18} color="#2563eb" />
              <strong>{fileMeta.name}</strong>
              <span className="kpi-note">({formatFileSize(fileMeta.sizeBytes)})</span>
              <StatusBadge
                label={
                  parsedState.isValid
                    ? `${parsedState.transactions.length.toLocaleString()} Valid Rows`
                    : `${parsedState.validationErrors.length} Validation Error(s)`
                }
                variant={parsedState.isValid ? 'ok' : 'error'}
              />
            </div>

            <button type="button" className="btn" onClick={resetUpload} disabled={isSubmitting}>
              <Trash2 size={14} />
              <span>Clear File</span>
            </button>
          </div>

          {parsedState.hadTargetColumn ? (
            <div className="info-banner">
              Detected <code>Class</code> column in the uploaded CSV. It has been automatically
              excluded so target labels cannot influence model inference.
            </div>
          ) : null}

          {visibleErrors.length > 0 ? (
            <div className="data-table-wrap" style={{ marginBottom: '1rem' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>CSV Line</th>
                    <th>Column</th>
                    <th>Value</th>
                    <th>Validation Issue</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleErrors.map((err, idx) => (
                    <tr key={`${err.rowNumber}-${err.column}-${idx}`}>
                      <td>Line {err.rowNumber}</td>
                      <td>
                        <code>{err.column}</code>
                      </td>
                      <td>{err.value}</td>
                      <td style={{ color: '#dc2626' }}>{err.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {parsedState.validationErrors.length > visibleErrors.length ? (
                <p className="kpi-note" style={{ marginTop: '0.5rem' }}>
                  Showing first {visibleErrors.length} of{' '}
                  {parsedState.validationErrors.length} validation errors.
                </p>
              ) : null}
            </div>
          ) : null}

          {previewRows.length > 0 ? (
            <div style={{ marginBottom: '1rem' }}>
              <h3 style={{ margin: '0 0 0.5rem', fontSize: '0.92rem' }}>
                Transaction Preview (First {previewRows.length} of{' '}
                {parsedState.transactions.length.toLocaleString()} rows)
              </h3>
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Row #</th>
                      <th>Time</th>
                      <th>V1</th>
                      <th>V2</th>
                      <th>V3</th>
                      <th>V14</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row, idx) => (
                      <tr key={idx}>
                        <td>#{idx + 1}</td>
                        <td>{row.Time}</td>
                        <td>{row.V1}</td>
                        <td>{row.V2}</td>
                        <td>{row.V3}</td>
                        <td>{row.V14}</td>
                        <td>{row.Amount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <div className="toolbar-row">
            <div className="kpi-note">
              Active model:{' '}
              <strong>{selectedModelDisplayName || selectedModel || 'None selected'}</strong>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={!parsedState.isValid || !selectedModel || isSubmitting}
              onClick={handleStartBatch}
            >
              {isSubmitting ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Play size={14} />
              )}
              <span>
                {isSubmitting ? 'Processing Batch Predictions...' : 'Run Batch Prediction'}
              </span>
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
};

export default BatchCsvUpload;
