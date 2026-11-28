import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccDivision, ComplaintCase } from '../types';
import { formatDateTime, formatKes } from '../api/client';
import { ACC_DIVISIONS } from '../components/CommissionCaseModal';
import { CountyMapDatum, KenyaCountyMap } from '../components/KenyaCountyMap';

interface ReportsAnalyticsPageProps {
  complaints: ComplaintCase[];
  theme: 'light' | 'dark';
  onSelectCase: (c: ComplaintCase) => void;
}

type PeriodPreset = 'all' | '7d' | '30d' | '90d' | 'ytd' | 'custom';

const inferDivision = (c: ComplaintCase): AccDivision => {
  if (c.currentDivision) return c.currentDivision;
  if (c.stageIndex === 0) return 'Registry Division';
  if (c.stageIndex === 1) return 'Review & Investigation Division';
  if (c.stageIndex === 2) return 'IHADR Division';
  if (c.stageIndex === 3) return 'Prosecution Division';
  return 'Closed / Archived';
};

const parseIsoDate = (raw?: string): Date | null => {
  if (!raw) return null;
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
};

export const ReportsAnalyticsPage: React.FC<ReportsAnalyticsPageProps> = ({
  complaints,
  theme,
  onSelectCase
}) => {
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('all');
  const [customFrom, setCustomFrom] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 90);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [divisionFilter, setDivisionFilter] = useState<string>('ALL');
  const [countyFilter, setCountyFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [exportMenuOpen]);

  const uniqueCounties = useMemo(() => {
    const set = new Set<string>();
    complaints.forEach((c) => {
      const cty = (c.complainantCounty || '').trim();
      if (cty) set.add(cty);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [complaints]);

  const uniqueCategories = useMemo(() => {
    const set = new Set<string>();
    complaints.forEach((c) => {
      if (c.category) set.add(c.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [complaints]);

  const periodRange = useMemo(() => {
    const now = new Date();
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    if (periodPreset === 'all') {
      return { start: null as Date | null, end: null as Date | null, label: 'All Time' };
    }
    if (periodPreset === '7d') {
      const start = new Date(now);
      start.setDate(start.getDate() - 7);
      return { start, end: endOfToday, label: 'Last 7 Days' };
    }
    if (periodPreset === '30d') {
      const start = new Date(now);
      start.setDate(start.getDate() - 30);
      return { start, end: endOfToday, label: 'Last 30 Days' };
    }
    if (periodPreset === '90d') {
      const start = new Date(now);
      start.setDate(start.getDate() - 90);
      return { start, end: endOfToday, label: 'Last 90 Days (Quarter)' };
    }
    if (periodPreset === 'ytd') {
      const start = new Date(now.getFullYear(), 0, 1);
      return { start, end: endOfToday, label: `Year to Date (${now.getFullYear()})` };
    }
    const start = customFrom ? new Date(`${customFrom}T00:00:00`) : null;
    const end = customTo ? new Date(`${customTo}T23:59:59.999`) : null;
    return {
      start: start && !isNaN(start.getTime()) ? start : null,
      end: end && !isNaN(end.getTime()) ? end : null,
      label: `${customFrom || 'Start'} to ${customTo || 'Today'}`
    };
  }, [periodPreset, customFrom, customTo]);

  // Filter complaints by period + division + category (used for map so pins stay visible even when one county is clicked)
  const periodAndScopeComplaints = useMemo(() => {
    return complaints.filter((c) => {
      const dt = parseIsoDate(c.submittedAt);
      if (periodRange.start && dt && dt < periodRange.start) return false;
      if (periodRange.end && dt && dt > periodRange.end) return false;
      if (divisionFilter !== 'ALL' && inferDivision(c) !== divisionFilter) return false;
      if (categoryFilter !== 'ALL' && c.category !== categoryFilter) return false;
      return true;
    });
  }, [complaints, periodRange, divisionFilter, categoryFilter]);

  // Final filtered list including county filter
  const filteredComplaints = useMemo(() => {
    if (countyFilter === 'ALL') return periodAndScopeComplaints;
    return periodAndScopeComplaints.filter(
      (c) => (c.complainantCounty || '').trim().toLowerCase() === countyFilter.toLowerCase()
    );
  }, [periodAndScopeComplaints, countyFilter]);

  // KPI metrics
  const metrics = useMemo(() => {
    const total = filteredComplaints.length;
    const resolved = filteredComplaints.filter((c) => c.stageIndex === 4).length;
    const active = total - resolved;
    const claimed = filteredComplaints.reduce((acc, c) => acc + (c.claimedAmountKes || 0), 0);
    const recovered = filteredComplaints.reduce((acc, c) => acc + (c.recoveredAmountKes || 0), 0);
    const nowMs = Date.now();
    let totalOpenAgeDays = 0;
    let slaBreaches = 0;
    const ageing = { '0–14 days': 0, '15–30 days': 0, '31–90 days': 0, '90+ days': 0 };

    filteredComplaints.forEach((c) => {
      if (c.stageIndex >= 4) return;
      const dt = parseIsoDate(c.submittedAt);
      const days = dt ? Math.max(0, Math.floor((nowMs - dt.getTime()) / 86400000)) : 0;
      totalOpenAgeDays += days;
      if (days <= 14) ageing['0–14 days'] += 1;
      else if (days <= 30) ageing['15–30 days'] += 1;
      else if (days <= 90) ageing['31–90 days'] += 1;
      else {
        ageing['90+ days'] += 1;
        slaBreaches += 1;
      }
    });

    const avgOpenDays = active > 0 ? Math.round(totalOpenAgeDays / active) : 0;
    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;

    return { total, active, resolved, claimed, recovered, avgOpenDays, slaBreaches, resolutionRate, ageing };
  }, [filteredComplaints]);

  // County map data (from periodAndScopeComplaints so all active counties stay pinned on the map)
  const countyMapData: CountyMapDatum[] = useMemo(() => {
    const map = new Map<
      string,
      {
        county: string;
        count: number;
        activeCount: number;
        resolvedCount: number;
        claimedKes: number;
        recoveredKes: number;
        catCounts: Record<string, number>;
      }
    >();

    periodAndScopeComplaints.forEach((c) => {
      const raw = (c.complainantCounty || 'Unspecified').trim() || 'Unspecified';
      const key = raw.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          county: raw,
          count: 0,
          activeCount: 0,
          resolvedCount: 0,
          claimedKes: 0,
          recoveredKes: 0,
          catCounts: {}
        });
      }
      const entry = map.get(key)!;
      entry.count += 1;
      if (c.stageIndex === 4) entry.resolvedCount += 1;
      else entry.activeCount += 1;
      entry.claimedKes += c.claimedAmountKes || 0;
      entry.recoveredKes += c.recoveredAmountKes || 0;
      entry.catCounts[c.category] = (entry.catCounts[c.category] || 0) + 1;
    });

    return Array.from(map.values())
      .map((e) => {
        const topCat = Object.entries(e.catCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'General';
        return {
          county: e.county,
          count: e.count,
          activeCount: e.activeCount,
          resolvedCount: e.resolvedCount,
          claimedKes: e.claimedKes,
          recoveredKes: e.recoveredKes,
          topCategory: topCat
        };
      })
      .sort((a, b) => b.count - a.count);
  }, [periodAndScopeComplaints]);

  // Monthly Trend Graph data (last 6 months or months covered by filtered complaints)
  const monthlyTrend = useMemo(() => {
    const buckets = new Map<string, { key: string; label: string; filed: number; resolved: number }>();
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-KE', { month: 'short', year: '2-digit' });
      buckets.set(key, { key, label, filed: 0, resolved: 0 });
    }

    filteredComplaints.forEach((c) => {
      const dt = parseIsoDate(c.submittedAt);
      if (!dt) return;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      if (!buckets.has(key)) {
        const label = dt.toLocaleDateString('en-KE', { month: 'short', year: '2-digit' });
        buckets.set(key, { key, label, filed: 0, resolved: 0 });
      }
      const b = buckets.get(key)!;
      b.filed += 1;
      if (c.stageIndex === 4) b.resolved += 1;
    });

    return Array.from(buckets.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-8);
  }, [filteredComplaints]);

  // Division breakdown
  const divisionBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    ACC_DIVISIONS.forEach((d) => {
      counts[d] = 0;
    });
    filteredComplaints.forEach((c) => {
      const div = inferDivision(c);
      counts[div] = (counts[div] || 0) + 1;
    });
    return ACC_DIVISIONS.map((div) => ({ division: div, count: counts[div] || 0 }));
  }, [filteredComplaints]);

  // Top misconduct categories
  const categoryBreakdown = useMemo(() => {
    const map: Record<string, { count: number; claimedKes: number }> = {};
    filteredComplaints.forEach((c) => {
      const cat = c.category || 'Unspecified';
      if (!map[cat]) map[cat] = { count: 0, claimedKes: 0 };
      map[cat].count += 1;
      map[cat].claimedKes += c.claimedAmountKes || 0;
    });
    return Object.entries(map)
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.count - a.count);
  }, [filteredComplaints]);

  // Counsel workload
  const counselWorkload = useMemo(() => {
    const map: Record<string, { active: number; resolved: number; total: number; claimedKes: number }> = {};
    filteredComplaints.forEach((c) => {
      const name = c.assignedCounsel || 'Unassigned';
      if (!map[name]) map[name] = { active: 0, resolved: 0, total: 0, claimedKes: 0 };
      map[name].total += 1;
      if (c.stageIndex === 4) map[name].resolved += 1;
      else map[name].active += 1;
      map[name].claimedKes += c.claimedAmountKes || 0;
    });
    return Object.entries(map)
      .map(([counsel, v]) => ({ counsel, ...v }))
      .sort((a, b) => b.active - a.active || b.total - a.total);
  }, [filteredComplaints]);

  const handleExportCsv = () => {
    const headers = [
      'File Ref No',
      'Tracking No',
      'ACC Division',
      'Complainant',
      'County',
      'Advocate',
      'LSK No',
      'Misconduct Category',
      'Stage',
      'Urgency',
      'Assigned Counsel',
      'Claimed KES',
      'Recovered KES',
      'Intake Channel',
      'Submitted At'
    ];
    const rows = filteredComplaints.map((c) => [
      c.id,
      c.trackingNumber || '',
      `"${inferDivision(c).replace(/"/g, '""')}"`,
      `"${(c.complainantName || '').replace(/"/g, '""')}"`,
      `"${(c.complainantCounty || '').replace(/"/g, '""')}"`,
      `"${(c.advocateName || '').replace(/"/g, '""')}"`,
      c.advocateLskNumber || '',
      `"${(c.category || '').replace(/"/g, '""')}"`,
      `"${(c.status || '').replace(/"/g, '""')}"`,
      c.urgency,
      `"${(c.assignedCounsel || '').replace(/"/g, '""')}"`,
      c.claimedAmountKes || 0,
      c.recoveredAmountKes || 0,
      c.intakeChannel || 'Online',
      c.submittedAt || ''
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const safePeriod = periodRange.label.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
    const a = document.createElement('a');
    a.href = url;
    a.download = `ACCMIS_Executive_Report_${safePeriod}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
  };

  const handleExportPdf = () => {
    setExportMenuOpen(false);
    const esc = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const generatedAt = new Date().toLocaleString('en-KE');
    const scopeParts = [
      `Period: ${periodRange.label}`,
      divisionFilter !== 'ALL' ? `Division: ${divisionFilter}` : 'Division: All',
      countyFilter !== 'ALL' ? `County: ${countyFilter}` : 'County: All 47 Counties',
      categoryFilter !== 'ALL' ? `Category: ${categoryFilter}` : 'Category: All'
    ];
    const rowsHtml = filteredComplaints
      .map(
        (c) => `
          <tr>
            <td style="font-family:monospace;font-weight:700;">${esc(c.id)}</td>
            <td>${esc(c.complainantCounty || '—')}</td>
            <td>${esc(inferDivision(c))}</td>
            <td>${esc(c.category)}</td>
            <td>${esc(c.advocateName)}</td>
            <td style="text-align:right;font-family:monospace;">${esc(formatKes(c.claimedAmountKes))}</td>
            <td style="text-align:right;font-family:monospace;">${esc(formatKes(c.recoveredAmountKes))}</td>
            <td>${esc(formatDateTime(c.submittedAt))}</td>
          </tr>`
      )
      .join('');

    const countySummaryHtml = countyMapData
      .slice(0, 12)
      .map(
        (cty) =>
          `<tr><td>${esc(cty.county)}</td><td style="text-align:right;">${cty.count}</td><td style="text-align:right;">${cty.activeCount}</td><td style="text-align:right;">${cty.resolvedCount}</td><td style="text-align:right;font-family:monospace;">${esc(formatKes(cty.claimedKes))}</td></tr>`
      )
      .join('');

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>ACCMIS Executive Report — ${esc(periodRange.label)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1f2937; margin: 28px; font-size: 12px; line-height: 1.45; }
    .hdr { border-bottom: 3px solid #94510d; padding-bottom: 12px; margin-bottom: 16px; }
    .hdr h1 { margin: 4px 0; font-size: 18px; color: #5c3a28; }
    .sub { font-size: 11px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700; }
    .meta { margin-top: 8px; font-size: 11px; color: #374151; }
    .stats { display: flex; gap: 14px; margin: 14px 0 18px; }
    .stat { flex: 1; border: 1px solid #e5e7eb; border-radius: 6px; padding: 10px 12px; background: #fafaf9; }
    .stat .k { font-size: 10px; text-transform: uppercase; color: #6b7280; font-weight: 700; }
    .stat .v { font-size: 15px; font-weight: 800; color: #5c3a28; margin-top: 2px; }
    h2 { font-size: 13px; color: #94510d; text-transform: uppercase; letter-spacing: 0.05em; margin: 18px 0 8px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th, td { border: 1px solid #e5e7eb; padding: 6px 8px; text-align: left; font-size: 11px; }
    th { background: #f5f0eb; color: #5c3a28; font-weight: 700; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div class="sub">Republic of Kenya • Office of the Attorney General • Advocates Complaints Commission (ACC)</div>
    <h1>ACCMIS Executive Report — ${esc(periodRange.label)}</h1>
    <div class="meta">${esc(scopeParts.join(' | '))} • Generated: ${esc(generatedAt)}</div>
  </div>
  <div class="stats">
    <div class="stat"><div class="k">Complaints in Scope</div><div class="v">${metrics.total} (${metrics.active} Active / ${metrics.resolved} Closed)</div></div>
    <div class="stat"><div class="k">Total Claimed</div><div class="v">${esc(formatKes(metrics.claimed))}</div></div>
    <div class="stat"><div class="k">Total Recovered</div><div class="v">${esc(formatKes(metrics.recovered))}</div></div>
    <div class="stat"><div class="k">Resolution Rate</div><div class="v">${metrics.resolutionRate}%</div></div>
  </div>
  <h2>County Summary</h2>
  <table>
    <thead><tr><th>County</th><th style="text-align:right;">Total</th><th style="text-align:right;">Active</th><th style="text-align:right;">Closed</th><th style="text-align:right;">Claimed KES</th></tr></thead>
    <tbody>${countySummaryHtml || '<tr><td colspan="5">No county data in selected scope.</td></tr>'}</tbody>
  </table>
  <h2>Complaints Register (${filteredComplaints.length})</h2>
  <table>
    <thead><tr><th>File Ref</th><th>County</th><th>ACC Division</th><th>Category</th><th>Advocate</th><th style="text-align:right;">Claimed</th><th style="text-align:right;">Recovered</th><th>Filed</th></tr></thead>
    <tbody>${rowsHtml || '<tr><td colspan="8">No complaints in selected period.</td></tr>'}</tbody>
  </table>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=960,height=800');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 250);
    }
  };

  const hasActiveFilters =
    periodPreset !== 'all' || divisionFilter !== 'ALL' || countyFilter !== 'ALL' || categoryFilter !== 'ALL';

  const maxTrendVal = Math.max(1, ...monthlyTrend.map((m) => Math.max(m.filed, m.resolved)));
  const ageingEntries = Object.entries(metrics.ageing);
  const maxAgeingVal = Math.max(1, ...ageingEntries.map(([, v]) => v));
  const maxDivVal = Math.max(1, ...divisionBreakdown.map((d) => d.count));
  const maxCatVal = Math.max(1, ...categoryBreakdown.map((c) => c.count));

  return (
    <div className="tab-view active" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Multi-Criteria Period & Scope Filter Bar (Fixed layout — never shifts when filters change) */}
      <div
        className="glass-card"
        style={{
          padding: '16px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          position: 'relative',
          zIndex: 50,
          overflow: 'visible'
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: '12px',
            alignItems: 'end'
          }}
        >
          <div style={{ minWidth: 0 }}>
            <label className="form-label">Reporting Period</label>
            <select
              className="form-select"
              style={{ width: '100%', maxWidth: '100%', textOverflow: 'ellipsis' }}
              value={periodPreset}
              onChange={(e) => setPeriodPreset(e.target.value as PeriodPreset)}
            >
              <option value="all">All Time</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days (Quarterly)</option>
              <option value="ytd">Year to Date ({new Date().getFullYear()})</option>
              <option value="custom">Custom Date Range...</option>
            </select>
          </div>

          <div style={{ minWidth: 0 }}>
            <label className="form-label">ACC Division</label>
            <select
              className="form-select"
              style={{ width: '100%', maxWidth: '100%', textOverflow: 'ellipsis' }}
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
            >
              <option value="ALL">All ACC Divisions</option>
              {ACC_DIVISIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div style={{ minWidth: 0 }}>
            <label className="form-label">County</label>
            <select
              className="form-select"
              style={{ width: '100%', maxWidth: '100%', textOverflow: 'ellipsis' }}
              value={countyFilter}
              onChange={(e) => setCountyFilter(e.target.value)}
            >
              <option value="ALL">All 47 Counties</option>
              {uniqueCounties.map((cty) => (
                <option key={cty} value={cty}>
                  {cty}
                </option>
              ))}
            </select>
          </div>

          <div style={{ minWidth: 0 }}>
            <label className="form-label">Misconduct Category</label>
            <select
              className="form-select"
              style={{ width: '100%', maxWidth: '100%', textOverflow: 'ellipsis' }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="ALL">All Categories</option>
              {uniqueCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {periodPreset === 'custom' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 220px))', gap: '12px' }}>
            <div style={{ minWidth: 0 }}>
              <label className="form-label">From Date</label>
              <input
                type="date"
                className="form-input"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
              />
            </div>
            <div style={{ minWidth: 0 }}>
              <label className="form-label">To Date</label>
              <input
                type="date"
                className="form-input"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
              />
            </div>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            paddingTop: '10px',
            borderTop: '1px solid var(--subtle-border)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', flex: '1 1 260px', minWidth: 0, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            <span>
              Active Scope: <strong style={{ color: 'var(--text-main)' }}>{periodRange.label}</strong>
              {divisionFilter !== 'ALL' ? ` • ${divisionFilter}` : ''}
              {countyFilter !== 'ALL' ? ` • ${countyFilter} County` : ''}
              {categoryFilter !== 'ALL' ? ` • ${categoryFilter}` : ''}
            </span>
            <span className="pill-tag bronze" style={{ fontSize: '0.72rem' }}>
              Showing {filteredComplaints.length} of {complaints.length} Total Complaints
            </span>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}>
            <button
              type="button"
              className="action-btn-secondary"
              disabled={!hasActiveFilters}
              onClick={() => {
                setPeriodPreset('all');
                setDivisionFilter('ALL');
                setCountyFilter('ALL');
                setCategoryFilter('ALL');
              }}
              style={{
                height: '38px',
                padding: '0 14px',
                fontSize: '0.78rem',
                opacity: hasActiveFilters ? 1 : 0.45,
                cursor: hasActiveFilters ? 'pointer' : 'not-allowed'
              }}
            >
              <i className="fa-solid fa-rotate-left"></i>
              <span>Reset Filters</span>
            </button>
            <div ref={exportMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="action-btn-primary"
                onClick={() => setExportMenuOpen((v) => !v)}
                style={{ height: '38px', padding: '0 16px', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
              >
                <i className="fa-solid fa-download"></i>
                <span>Export Selected Period</span>
                <i className={`fa-solid fa-chevron-${exportMenuOpen ? 'up' : 'down'}`} style={{ fontSize: '0.68rem', marginLeft: '2px' }}></i>
              </button>
              {exportMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    minWidth: '215px',
                    borderRadius: '10px',
                    background: 'var(--dropdown-bg, var(--bg-surface-lowest))',
                    border: '1px solid var(--acc-accent-border)',
                    boxShadow: '0 14px 32px rgba(0, 0, 0, 0.28)',
                    padding: '6px',
                    zIndex: 2500,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                  }}
                >
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '9px',
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      background: 'transparent',
                      color: 'var(--text-main)',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    <i className="fa-solid fa-file-csv" style={{ color: 'var(--acc-green-text)', width: '16px' }}></i>
                    <span>Export as CSV (.csv)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '9px',
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      background: 'transparent',
                      color: 'var(--text-main)',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    <i className="fa-solid fa-file-pdf" style={{ color: 'var(--acc-red-text)', width: '16px' }}></i>
                    <span>Export as PDF (.pdf)</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Real Kenya Map + County Ranked Table */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: '18px', position: 'relative', zIndex: 1 }}>
        <div className="glass-card" style={{ padding: '18px 20px', gridColumn: 'span 1' }}>
          <KenyaCountyMap
            countyData={countyMapData}
            selectedCounty={countyFilter}
            theme={theme}
            onSelectCounty={setCountyFilter}
          />
        </div>

        <div className="glass-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                Complaints by County ({countyMapData.length})
              </h3>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Click any county row to highlight &amp; zoom on the Kenya map
              </div>
            </div>
            {countyFilter !== 'ALL' && (
              <button
                type="button"
                className="action-btn-secondary"
                onClick={() => setCountyFilter('ALL')}
                style={{ padding: '4px 10px', fontSize: '0.72rem' }}
              >
                Show All
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '420px', overflowY: 'auto' }}>
            {countyMapData.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                No county records in the selected period.
              </div>
            ) : (
              countyMapData.map((cty) => {
                const isSelected = countyFilter.toLowerCase() === cty.county.toLowerCase();
                const pct = Math.round((cty.count / Math.max(1, periodAndScopeComplaints.length)) * 100);
                return (
                  <div
                    key={cty.county}
                    onClick={() => setCountyFilter(isSelected ? 'ALL' : cty.county)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      background: isSelected ? 'var(--acc-accent-soft)' : 'var(--subtle-surface)',
                      border: isSelected ? '1px solid var(--acc-accent-border)' : '1px solid var(--subtle-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem' }}>
                      <strong style={{ color: 'var(--text-main)' }}>
                        <i className="fa-solid fa-location-dot" style={{ color: 'var(--acc-accent)', marginRight: '6px' }}></i>
                        {cty.county}
                      </strong>
                      <span style={{ fontFamily: 'JetBrains Mono', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                        {cty.count} ({pct}%)
                      </span>
                    </div>
                    <div style={{ height: '6px', borderRadius: '999px', background: 'var(--subtle-border)', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.max(4, pct)}%`, height: '100%', background: isSelected ? '#15803d' : '#94510d' }} />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      <span>{cty.activeCount} active • {cty.resolvedCount} closed</span>
                      <span>Claimed: {formatKes(cty.claimedKes)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Visual Graphs Row: Monthly Trend + Open Case Ageing */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: '18px' }}>
        {/* Graph 1: Monthly Filings vs Resolutions Bar Chart */}
        <div className="glass-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                Monthly Complaints Trend (Filed vs. Closed)
              </h3>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Filing intake volume compared to closed determinations
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#94510d', display: 'inline-block' }} />
                Filed
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#15803d', display: 'inline-block' }} />
                Closed
              </span>
            </div>
          </div>

          <div style={{ width: '100%', overflowX: 'auto' }}>
            <svg viewBox="0 0 520 210" style={{ width: '100%', minWidth: '340px', height: '210px', display: 'block' }}>
              {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
                const y = 175 - t * 140;
                return (
                  <g key={idx}>
                    <line x1="36" y1={y} x2="505" y2={y} stroke="var(--subtle-border)" strokeDasharray="3,3" />
                    <text x="28" y={y + 4} textAnchor="end" fontSize="10" fill="var(--text-muted)" fontFamily="JetBrains Mono">
                      {Math.round(maxTrendVal * t)}
                    </text>
                  </g>
                );
              })}

              {monthlyTrend.map((m, idx) => {
                const slotW = (505 - 44) / Math.max(1, monthlyTrend.length);
                const cx = 44 + idx * slotW + slotW / 2;
                const barW = Math.min(20, slotW * 0.32);
                const filedH = (m.filed / maxTrendVal) * 140;
                const resH = (m.resolved / maxTrendVal) * 140;
                return (
                  <g key={m.key}>
                    <rect
                      x={cx - barW - 2}
                      y={175 - filedH}
                      width={barW}
                      height={Math.max(filedH, m.filed > 0 ? 4 : 0)}
                      rx="4"
                      fill="#94510d"
                    />
                    {m.filed > 0 && (
                      <text x={cx - barW / 2 - 2} y={170 - filedH} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text-main)" fontFamily="JetBrains Mono">
                        {m.filed}
                      </text>
                    )}
                    <rect
                      x={cx + 2}
                      y={175 - resH}
                      width={barW}
                      height={Math.max(resH, m.resolved > 0 ? 4 : 0)}
                      rx="4"
                      fill="#15803d"
                    />
                    {m.resolved > 0 && (
                      <text x={cx + barW / 2 + 2} y={170 - resH} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--acc-green-text)" fontFamily="JetBrains Mono">
                        {m.resolved}
                      </text>
                    )}
                    <text x={cx} y="194" textAnchor="middle" fontSize="10" fill="var(--text-muted)">
                      {m.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Graph 2: Open Case Ageing SLA Graph */}
        <div className="glass-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
              Open Case Ageing &amp; SLA Distribution
            </h3>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Active cases grouped by days elapsed since Registry filing
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', justifyContent: 'center', flex: 1 }}>
            {ageingEntries.map(([bucket, count]) => {
              const pct = Math.round((count / maxAgeingVal) * 100);
              const color =
                bucket === '90+ days'
                  ? '#b91c1c'
                  : bucket === '31–90 days'
                    ? '#d97706'
                    : bucket === '15–30 days'
                      ? '#94510d'
                      : '#15803d';
              return (
                <div key={bucket} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                    <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>{bucket}</span>
                    <span style={{ fontFamily: 'JetBrains Mono', fontWeight: 800, color }}>
                      {count} open file{count === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div style={{ height: '12px', borderRadius: '999px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${count > 0 ? Math.max(6, pct) : 0}%`,
                        height: '100%',
                        background: color,
                        borderRadius: '999px',
                        transition: 'width 0.3s ease'
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Division Breakdown, Top Misconduct Categories & State Counsel Workload */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '18px' }}>
        {/* Division Distribution */}
        <div className="glass-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
            Cases by ACC Division
          </h3>
          {divisionBreakdown.map((d) => (
            <div key={d.division} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                <span>{d.division}</span>
                <strong style={{ fontFamily: 'JetBrains Mono' }}>{d.count}</strong>
              </div>
              <div style={{ height: '7px', borderRadius: '999px', background: 'var(--subtle-border)', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${d.count > 0 ? Math.max(6, Math.round((d.count / maxDivVal) * 100)) : 0}%`,
                    height: '100%',
                    background: d.division === 'Closed / Archived' ? '#15803d' : '#94510d'
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Top Misconduct Categories */}
        <div className="glass-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
            Top Misconduct Categories (SOPPEC)
          </h3>
          {categoryBreakdown.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No complaints in selected scope.</div>
          ) : (
            categoryBreakdown.slice(0, 7).map((cat) => (
              <div key={cat.category} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '0.79rem' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat.category}</span>
                  <strong style={{ fontFamily: 'JetBrains Mono', whiteSpace: 'nowrap' }}>
                    {cat.count} • {formatKes(cat.claimedKes)}
                  </strong>
                </div>
                <div style={{ height: '6px', borderRadius: '999px', background: 'var(--subtle-border)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${Math.max(6, Math.round((cat.count / maxCatVal) * 100))}%`,
                      height: '100%',
                      background: '#5c3a28'
                    }}
                  />
                </div>
              </div>
            ))
          )}
        </div>

        {/* Counsel Workload */}
        <div className="glass-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
            State Counsel Workload Allocation
          </h3>
          {counselWorkload.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No assignments in selected scope.</div>
          ) : (
            counselWorkload.map((w) => (
              <div
                key={w.counsel}
                style={{
                  padding: '8px 10px',
                  borderRadius: '8px',
                  background: 'var(--subtle-surface)',
                  border: '1px solid var(--subtle-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  fontSize: '0.79rem'
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {w.counsel}
                  </div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                    Exposure: {formatKes(w.claimedKes)}
                  </div>
                </div>
                <div style={{ textAlign: 'right', whiteSpace: 'nowrap', fontFamily: 'JetBrains Mono' }}>
                  <strong style={{ color: 'var(--acc-accent)' }}>{w.active} active</strong>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    {w.resolved} closed / {w.total} total
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Filtered Period Docket Table */}
      <div className="glass-card" style={{ padding: '18px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
              Included Complaints in Export Scope ({filteredComplaints.length})
            </h3>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Click any row to open the full Counsel case file
            </div>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--subtle-border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.72rem', textTransform: 'uppercase' }}>
                <th style={{ padding: '8px 10px' }}>File Ref</th>
                <th style={{ padding: '8px 10px' }}>County</th>
                <th style={{ padding: '8px 10px' }}>Division</th>
                <th style={{ padding: '8px 10px' }}>Category</th>
                <th style={{ padding: '8px 10px' }}>Advocate</th>
                <th style={{ padding: '8px 10px' }}>Claimed</th>
                <th style={{ padding: '8px 10px' }}>Filed</th>
              </tr>
            </thead>
            <tbody>
              {filteredComplaints.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No complaints match the selected reporting period and filters.
                  </td>
                </tr>
              ) : (
                filteredComplaints.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onSelectCase(c)}
                    style={{ borderBottom: '1px solid var(--subtle-border)', cursor: 'pointer' }}
                  >
                    <td style={{ padding: '9px 10px', fontFamily: 'JetBrains Mono', fontWeight: 700, color: 'var(--acc-accent)' }}>
                      {c.id}
                    </td>
                    <td style={{ padding: '9px 10px' }}>{c.complainantCounty || '—'}</td>
                    <td style={{ padding: '9px 10px' }}>{inferDivision(c)}</td>
                    <td style={{ padding: '9px 10px' }}>{c.category}</td>
                    <td style={{ padding: '9px 10px' }}>{c.advocateName}</td>
                    <td style={{ padding: '9px 10px', fontFamily: 'JetBrains Mono' }}>{formatKes(c.claimedAmountKes)}</td>
                    <td style={{ padding: '9px 10px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{formatDateTime(c.submittedAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
