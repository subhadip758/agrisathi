import React, { useState } from 'react';
import { downloadCsv, downloadExcel } from '../utils/exportUtils';

export function CropsCatalogModule({ crops, onCreateCrop, onDeleteCrop, onAddDisease }) {
  const [form, setForm] = useState({ name: '', scientificName: '', category: 'Cereal', seasons: 'Kharif, Rabi', suitableSoils: 'Alluvial, Loamy', irrigationRequirements: 'Moderate', description: '' });
  const [diseaseForm, setDiseaseForm] = useState({ cropId: '', name: '', symptoms: '', preventiveMeasures: '', treatmentRecommendations: '', referenceSource: '' });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onCreateCrop({
              ...form,
              seasons: form.seasons.split(',').map((s) => s.trim()).filter(Boolean),
              suitableSoils: form.suitableSoils.split(',').map((s) => s.trim()).filter(Boolean),
            });
            setForm({ name: '', scientificName: '', category: 'Cereal', seasons: 'Kharif, Rabi', suitableSoils: 'Alluvial, Loamy', irrigationRequirements: 'Moderate', description: '' });
          }}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs"
        >
          <h3 className="text-sm font-black text-emerald-300 uppercase">Add Crop to Catalog</h3>
          <div className="grid grid-cols-2 gap-2">
            <input required placeholder="Crop Name (e.g. Wheat)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <input placeholder="Scientific Name" value={form.scientificName} onChange={(e) => setForm({ ...form, scientificName: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <input placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
            <input placeholder="Seasons (comma-separated)" value={form.seasons} onChange={(e) => setForm({ ...form, seasons: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          </div>
          <textarea rows={2} placeholder="Cultivation description & guidelines" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">Add Crop</button>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!diseaseForm.cropId) return;
            onAddDisease(diseaseForm.cropId, diseaseForm);
            setDiseaseForm({ cropId: '', name: '', symptoms: '', preventiveMeasures: '', treatmentRecommendations: '', referenceSource: '' });
          }}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs"
        >
          <h3 className="text-sm font-black text-amber-300 uppercase">Add Disease to Crop</h3>
          <select required value={diseaseForm.cropId} onChange={(e) => setDiseaseForm({ ...diseaseForm, cropId: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white">
            <option value="">Select Crop...</option>
            {crops.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
          <input required placeholder="Disease Name" value={diseaseForm.name} onChange={(e) => setDiseaseForm({ ...diseaseForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input placeholder="Symptoms" value={diseaseForm.symptoms} onChange={(e) => setDiseaseForm({ ...diseaseForm, symptoms: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input placeholder="Treatment & Reference (e.g. ICAR)" value={diseaseForm.treatmentRecommendations} onChange={(e) => setDiseaseForm({ ...diseaseForm, treatmentRecommendations: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <button type="submit" className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold">Add Disease Entry</button>
        </form>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
        <h3 className="text-sm font-black text-white uppercase">Crop &amp; Disease Database ({crops.length})</h3>
        {crops.length === 0 ? <p className="text-slate-400">No crops added yet.</p> : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {crops.map((c) => (
              <div key={c._id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-300 text-sm">{c.name} <span className="text-slate-400 font-normal italic">{c.scientificName}</span></span>
                  <button onClick={() => onDeleteCrop(c._id)} className="text-rose-400 hover:underline">Delete</button>
                </div>
                <div className="text-slate-400">{c.category} · Seasons: {(c.seasons || []).join(', ')}</div>
                <div className="text-slate-300">Diseases recorded: {(c.diseases || []).length}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AdvisoriesModule({ advisories, onCreateAdvisory, onUpdateAdvisory, onDeleteAdvisory }) {
  const [form, setForm] = useState({ title: '', category: 'crop_cultivation', targetCrop: 'All Crops', targetDistrict: 'All Districts', language: 'en', status: 'published', verificationStatus: 'verified', description: '', sourceOrganization: 'AgriSathi' });

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onCreateAdvisory(form);
          setForm({ title: '', category: 'crop_cultivation', targetCrop: 'All Crops', targetDistrict: 'All Districts', language: 'en', status: 'published', verificationStatus: 'verified', description: '', sourceOrganization: 'AgriSathi' });
        }}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs"
      >
        <h3 className="text-sm font-black text-emerald-300 uppercase">Publish Agricultural Advisory</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <input required placeholder="Advisory Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white">
            {['crop_cultivation', 'fertiliser_management', 'pest_management', 'disease_management', 'irrigation', 'harvesting', 'soil_health', 'seasonal_guidance', 'agricultural_news', 'emergency_warnings'].map((c) => (
              <option key={c} value={c}>{c.replace('_', ' ')}</option>
            ))}
          </select>
          <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white">
            <option value="published">Publish Now</option>
            <option value="draft">Save as Draft</option>
            <option value="scheduled">Scheduled</option>
          </select>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <input placeholder="Target Crop" value={form.targetCrop} onChange={(e) => setForm({ ...form, targetCrop: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input placeholder="Target District" value={form.targetDistrict} onChange={(e) => setForm({ ...form, targetDistrict: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input placeholder="Source Organization" value={form.sourceOrganization} onChange={(e) => setForm({ ...form, sourceOrganization: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        </div>
        <textarea required rows={3} placeholder="Advisory content..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">Save Advisory</button>
      </form>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
        <h3 className="text-sm font-black text-white uppercase">Advisories ({advisories.length})</h3>
        {advisories.length === 0 ? <p className="text-slate-400">No advisories yet.</p> : advisories.map((a) => (
          <div key={a._id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-white text-sm">{a.title}</div>
              <div className="text-slate-400">{a.category} · {a.targetCrop} · {a.targetDistrict} · Status: <span className="text-emerald-300 font-bold">{a.status}</span></div>
            </div>
            <div className="flex gap-2">
              {a.status !== 'published' && <button onClick={() => onUpdateAdvisory(a._id, { status: 'published' })} className="px-2.5 py-1 rounded bg-emerald-600/30 text-emerald-300">Publish</button>}
              {a.status !== 'archived' && <button onClick={() => onUpdateAdvisory(a._id, { status: 'archived' })} className="px-2.5 py-1 rounded bg-slate-800 text-slate-300">Archive</button>}
              <button onClick={() => onDeleteAdvisory(a._id)} className="px-2.5 py-1 rounded bg-rose-600/30 text-rose-300">Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function KnowledgeBaseModule({ docs, onCreateDoc, onUpdateStatus, onDeleteDoc }) {
  const [form, setForm] = useState({ title: '', sourceOrganization: 'ICAR', author: '', referenceUrl: '', crop: 'General', region: 'All India' });
  return (
    <div className="space-y-6 text-xs">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onCreateDoc(form);
          setForm({ title: '', sourceOrganization: 'ICAR', author: '', referenceUrl: '', crop: 'General', region: 'All India' });
        }}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3"
      >
        <h3 className="text-sm font-black text-cyan-300 uppercase">Add Agricultural Knowledge Source</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <input required placeholder="Document Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input required placeholder="Source Org (ICAR / KVK / Univ)" value={form.sourceOrganization} onChange={(e) => setForm({ ...form, sourceOrganization: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input placeholder="Reference URL" value={form.referenceUrl} onChange={(e) => setForm({ ...form, referenceUrl: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        </div>
        <button type="submit" className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold">Add Knowledge Record</button>
      </form>
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-black text-white uppercase">Knowledge Documents ({docs.length})</h3>
        {docs.map((d) => (
          <div key={d._id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-white">{d.title}</div>
              <div className="text-slate-400">{d.sourceOrganization} · {d.crop} · Status: <span className="text-amber-300 font-bold">{d.verificationStatus}</span></div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => onUpdateStatus(d._id, 'approved')} className="px-2.5 py-1 rounded bg-emerald-600/30 text-emerald-300">Approve</button>
              <button onClick={() => onUpdateStatus(d._id, 'rejected')} className="px-2.5 py-1 rounded bg-rose-600/30 text-rose-300">Reject</button>
              <button onClick={() => onDeleteDoc(d._id)} className="px-2.5 py-1 rounded bg-slate-800 text-slate-300">Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StaffDirectoryModule({ staff, onCreateStaff, onToggleStaff, onDeleteStaff }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', designation: 'Agronomist', department: 'Field Operations' });
  return (
    <div className="space-y-6 text-xs">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onCreateStaff(form);
          setForm({ name: '', email: '', phone: '', designation: 'Agronomist', department: 'Field Operations' });
        }}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3"
      >
        <h3 className="text-sm font-black text-emerald-300 uppercase">Admin Team Directory (Basic)</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <input required placeholder="Staff Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input required type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input required placeholder="Designation" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input placeholder="Department" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
        </div>
        <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">Add Staff Member</button>
      </form>
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2">
        {staff.map((m) => (
          <div key={m._id} className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between">
            <div>
              <div className="font-bold text-white">{m.name} ({m.designation})</div>
              <div className="text-slate-400">{m.email} · {m.phone || 'N/A'} · {m.department}</div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => onToggleStaff(m._id, m.status === 'active' ? 'inactive' : 'active')} className="px-2.5 py-1 rounded bg-slate-800 text-amber-300">
                {m.status === 'active' ? 'Deactivate' : 'Activate'}
              </button>
              <button onClick={() => onDeleteStaff(m._id)} className="px-2.5 py-1 rounded bg-rose-600/30 text-rose-300">Remove</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReportsModule({ adminFetch, auditLogs }) {
  const [type, setType] = useState('farmers');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(false);

  const runExport = async (fmt) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ type, ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();
      const data = await adminFetch(`/reports/export?${qs}`);
      const rows = data.rows || [];
      if (fmt === 'csv') downloadCsv(`agrisathi-${type}-report.csv`, rows);
      else if (fmt === 'excel') downloadExcel(`agrisathi-${type}-report.xls`, rows);
      else window.print();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-black text-emerald-300 uppercase">Generate &amp; Export Real Database Reports</h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <select value={type} onChange={(e) => setType(e.target.value)} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white">
            <option value="farmers">Farmer Registrations</option>
            <option value="scans">Disease Detection Scans</option>
            <option value="tickets">Support Tickets &amp; Feedback</option>
            <option value="listings">Marketplace Listings</option>
            <option value="advisories">Agricultural Advisories</option>
            <option value="schemes">Government Schemes</option>
          </select>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white" />
          <div className="flex gap-2">
            <button disabled={loading} onClick={() => runExport('csv')} className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">CSV</button>
            <button disabled={loading} onClick={() => runExport('excel')} className="px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold">Excel</button>
            <button disabled={loading} onClick={() => runExport('pdf')} className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold">Print/PDF</button>
          </div>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-black text-white uppercase">Recent Admin Audit Logs ({auditLogs.length})</h3>
        <div className="space-y-1.5 max-h-80 overflow-y-auto">
          {auditLogs.map((l) => (
            <div key={l._id} className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 flex justify-between">
              <span><strong className="text-emerald-300">{l.action}</strong> ({l.module}) — {l.details}</span>
              <span className="text-slate-400">{l.adminEmail} · {new Date(l.createdAt).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
