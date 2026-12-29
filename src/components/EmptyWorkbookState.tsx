import { FileSpreadsheet, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { canImportData } from '../lib/constants';

interface Props {
  title?: string;
  description?: string;
}

export function EmptyWorkbookState({
  title = 'Belum Ada Data Awal di Database Pusat',
  description = 'Lakukan impor awal satu kali menggunakan file MONITORING GRESIK DESEMBER 2026.xlsx. Setelah itu, seluruh staf dapat mengedit data ABR N langsung melalui HP tanpa mengunggah ulang Excel setiap hari.',
}: Props) {
  const { profile, setActiveSection } = useApp();
  const allowedToImport = canImportData(profile?.role);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 flex flex-col items-center text-center max-w-2xl mx-auto my-6">
      <div className="w-12 h-12 rounded-xl bg-slate-100 text-[#0B1B32] flex items-center justify-center mb-4">
        <FileSpreadsheet className="w-6 h-6" />
      </div>
      <h2 className="text-lg font-semibold text-slate-900 mb-2">{title}</h2>
      <p className="text-sm text-slate-600 leading-relaxed max-w-lg mb-6">{description}</p>
      {allowedToImport ? (
        <button
          type="button"
          onClick={() => setActiveSection('import')}
          className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0B1B32] rounded-xl hover:bg-[#132A4A] transition-colors whitespace-nowrap"
        >
          <Upload className="w-4 h-4" />
          Impor Data Awal (.xlsx)
        </button>
      ) : (
        <p className="text-xs text-slate-500">
          Hubungi Administrator Sistem atau Kepala Cabang untuk mengimpor workbook periode berjalan.
        </p>
      )}
    </div>
  );
}
