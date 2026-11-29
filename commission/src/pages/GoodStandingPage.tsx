import React, { useState, useEffect, useCallback } from 'react';
import {
  CertificateRequestRecord,
  CommissionStaff,
  commissionFetchCertificatesApi,
  commissionUpdateCertificateApi,
  formatDateTime
} from '../api/client';

interface GoodStandingPageProps {
  token: string;
  staff: CommissionStaff;
  onNotify: (msg: string) => void;
}

export const GoodStandingPage: React.FC<GoodStandingPageProps> = ({ token, staff, onNotify }) => {
  const [certs, setCerts] = useState<CertificateRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | 'Pending' | 'Approved' | 'Declined'>('ALL');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [previewCert, setPreviewCert] = useState<CertificateRequestRecord | null>(null);

  const loadCerts = useCallback(async () => {
    setLoading(true);
    try {
      const list = await commissionFetchCertificatesApi(token);
      setCerts(list);
    } catch {
      // keep existing
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadCerts();
  }, [loadCerts]);

  const handleDecision = async (cert: CertificateRequestRecord, status: 'Approved' | 'Declined') => {
    const note =
      status === 'Declined'
        ? window.prompt('Enter reason for declining Certificate of Good Standing:', cert.autoScreeningNote) || ''
        : 'Cleared against ACC complaints docket and Disciplinary Tribunal records.';
    setUpdatingId(cert.id);
    try {
      const res = await commissionUpdateCertificateApi(token, cert.id, {
        status,
        reviewedBy: `${staff.name} (${staff.role})`,
        reviewNote: note
      });
      const updated = res.certificate;
      const channels = (res.channelsDispatched || ['In-App']).join(', ');
      setCerts((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      onNotify(`Certificate ${cert.id} (${cert.advocateName}) marked as ${status}. Notified via ${channels}.`);
    } catch (err: any) {
      alert(err?.message || 'Failed to update certificate request.');
    } finally {
      setUpdatingId(null);
    }
  };

  const filtered = certs.filter((c) => filter === 'ALL' || c.status === filter);
  const pendingCount = certs.filter((c) => c.status === 'Pending').length;
  const approvedCount = certs.filter((c) => c.status === 'Approved').length;
  const declinedCount = certs.filter((c) => c.status === 'Declined').length;

  const printCertificate = (cert: CertificateRequestRecord) => {
    const issued = cert.issuedAt ? formatDateTime(cert.issuedAt) : formatDateTime(cert.requestedAt);
    const html = `
      <html>
        <head><title>ACC Certificate of Good Standing — ${cert.verificationCode}</title></head>
        <body style="font-family:Georgia,serif;padding:48px;max-width:760px;margin:0 auto;color:#1f1610;border:6px double #94510d;">
          <div style="text-align:center;margin-bottom:24px;">
            <div style="font-size:13px;letter-spacing:2px;font-weight:bold;color:#94510d;">REPUBLIC OF KENYA • OFFICE OF THE ATTORNEY GENERAL</div>
            <h1 style="margin:8px 0 4px;font-size:24px;">ADVOCATES COMPLAINTS COMMISSION</h1>
            <div style="font-size:12px;color:#555;">Established under Section 53 of the Advocates Act (Cap 16, Laws of Kenya)</div>
            <hr style="border:none;border-top:2px solid #94510d;margin:18px 0;" />
            <h2 style="margin:10px 0;font-size:20px;letter-spacing:1px;">CERTIFICATE OF GOOD STANDING</h2>
          </div>
          <p style="font-size:15px;line-height:1.8;">
            This is to certify that <strong>${cert.advocateName}</strong>, holding Law Society of Kenya Admission / Practising No.
            <strong>${cert.lskNumber}</strong>${cert.lawFirm ? ` of <strong>${cert.lawFirm}</strong>` : ''}, has been checked against
            the official records of the Advocates Complaints Commission and has <strong>no pending unresolved disciplinary complaints
            or active Disciplinary Tribunal sanctions</strong> as of the date of issue.
          </p>
          <p style="font-size:14px;line-height:1.7;"><strong>Purpose:</strong> ${cert.purpose}</p>
          <div style="margin:24px 0;padding:14px 18px;background:#faf5ee;border:1px solid #d4b48c;border-radius:8px;font-family:monospace;font-size:13px;">
            <div><strong>Certificate Reference:</strong> ${cert.id}</div>
            <div><strong>Public Verification Code:</strong> ${cert.verificationCode}</div>
            <div><strong>Date Issued:</strong> ${issued}</div>
            <div><strong>Authorized By:</strong> ${cert.reviewedBy || staff.name}</div>
          </div>
          <p style="font-size:12px;color:#666;margin-top:28px;">
            Verify authenticity anytime on the ACC Citizen Portal or via GET /api/certificates/verify/${cert.verificationCode}.
          </p>
        </body>
      </html>`;
    const w = window.open('', '_blank', 'width=840,height=920');
    if (w) {
      w.document.write(html);
      w.document.close();
      w.print();
    }
  };

  return (
    <div className="tab-view active">
      <div className="metrics-grid">
        <div className="glass-card metric-card">
          <div className="metric-header">
            <span className="metric-title">TOTAL REQUESTS</span>
            <div className="metric-icon-badge cyan">
              <i className="fa-solid fa-certificate"></i>
            </div>
          </div>
          <div className="metric-value">{certs.length}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Certificates of Good Standing</div>
        </div>
        <div className="glass-card metric-card">
          <div className="metric-header">
            <span className="metric-title">PENDING REVIEW</span>
            <div className="metric-icon-badge gold">
              <i className="fa-solid fa-hourglass-half"></i>
            </div>
          </div>
          <div className="metric-value">{pendingCount}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Awaiting Counsel Clearance</div>
        </div>
        <div className="glass-card metric-card">
          <div className="metric-header">
            <span className="metric-title">APPROVED &amp; ISSUED</span>
            <div className="metric-icon-badge green">
              <i className="fa-solid fa-circle-check"></i>
            </div>
          </div>
          <div className="metric-value">{approvedCount}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--acc-green-text)', fontWeight: 700 }}>
            Declined: {declinedCount}
          </div>
        </div>
      </div>

      <div className="acc-submissions-box">
        <div className="acc-submissions-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 className="acc-submissions-title">Certificates of Good Standing Desk</h2>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Automated ACC docket clearance check, supervisory issuance, and verifiable public certificate codes
            </div>
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {(['ALL', 'Pending', 'Approved', 'Declined'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={filter === tab ? 'action-btn-primary' : 'action-btn-secondary'}
                style={{ padding: '6px 12px', fontSize: '0.76rem' }}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="acc-submissions-list">
          {loading ? (
            <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading Good Standing requests...
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
              No Certificate of Good Standing requests in this view yet. Advocates can submit requests from the Citizen Portal’s Verify Advocate page.
            </div>
          ) : (
            filtered.map((cert) => (
              <div key={cert.id} className="acc-submission-row" style={{ cursor: 'default' }}>
                <div className="acc-submission-top">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="acc-submission-id">{cert.id}</span>
                    <span
                      className={`pill-tag ${
                        cert.status === 'Approved' ? 'green' : cert.status === 'Declined' ? 'danger' : 'gold'
                      }`}
                    >
                      {cert.status}
                    </span>
                    <span className={`pill-tag ${cert.autoScreeningEligible ? 'green' : 'danger'}`}>
                      {cert.autoScreeningEligible ? 'Auto-Check: Clear' : `Hold: ${cert.activeComplaintsCount} Active Case(s)`}
                    </span>
                    {cert.lskVerification && (
                      <span className={`pill-tag ${cert.lskVerification.verified ? 'bronze' : 'gold'}`}>
                        {cert.lskVerification.verified
                          ? `LSK Roll: ${cert.lskVerification.practicingStatus || 'Verified'} (${cert.lskVerification.practicingYear || 'Current'})`
                          : 'LSK Roll: Manual Check'}
                      </span>
                    )}
                  </div>
                  <div style={{ textAlign: 'right', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    <div style={{ fontFamily: 'JetBrains Mono', fontWeight: 700, color: 'var(--acc-accent)' }}>
                      {cert.verificationCode}
                    </div>
                    <div>Requested {formatDateTime(cert.requestedAt)}</div>
                  </div>
                </div>

                <div className="acc-submission-highlight" style={{ alignItems: 'center' }}>
                  <div>
                    <strong style={{ color: 'var(--text-main)' }}>{cert.advocateName}</strong> ({cert.lskNumber})
                    {cert.lawFirm ? ` • ${cert.lawFirm}` : ''} — <span style={{ color: 'var(--text-muted)' }}>{cert.purpose}</span>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                      {cert.autoScreeningNote}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {cert.status === 'Pending' && (
                      <>
                        <button
                          type="button"
                          className="action-btn-primary"
                          disabled={updatingId === cert.id}
                          onClick={() => handleDecision(cert, 'Approved')}
                          style={{ padding: '7px 12px', fontSize: '0.75rem' }}
                        >
                          <i className="fa-solid fa-check"></i>
                          <span>Approve &amp; Issue</span>
                        </button>
                        <button
                          type="button"
                          className="action-btn-secondary"
                          disabled={updatingId === cert.id}
                          onClick={() => handleDecision(cert, 'Declined')}
                          style={{
                            padding: '7px 12px',
                            fontSize: '0.75rem',
                            color: 'var(--acc-red-text)',
                            borderColor: 'var(--acc-red-border)'
                          }}
                        >
                          <i className="fa-solid fa-ban"></i>
                          <span>Decline</span>
                        </button>
                      </>
                    )}
                    {cert.status === 'Approved' && (
                      <button
                        type="button"
                        className="action-btn-secondary"
                        onClick={() => printCertificate(cert)}
                        style={{ padding: '7px 12px', fontSize: '0.75rem' }}
                      >
                        <i className="fa-solid fa-print" style={{ color: 'var(--acc-accent)' }}></i>
                        <span>Print Verifiable Certificate</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="action-btn-secondary"
                      onClick={() => setPreviewCert(cert)}
                      style={{ padding: '7px 12px', fontSize: '0.75rem' }}
                    >
                      <span>Details</span>
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {previewCert && (
        <div className="modal-overlay" onClick={() => setPreviewCert(null)}>
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '540px', width: '94%', padding: '22px 24px', gap: '12px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--acc-brand-heading)' }}>
                Certificate Request — {previewCert.id}
              </h3>
              <button
                type="button"
                className="action-btn-secondary"
                onClick={() => setPreviewCert(null)}
                style={{ width: '32px', height: '32px', padding: 0, justifyContent: 'center' }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <div style={{ fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div><strong>Advocate:</strong> {previewCert.advocateName} ({previewCert.lskNumber})</div>
              <div><strong>Verification Code:</strong> <span style={{ fontFamily: 'JetBrains Mono', color: 'var(--acc-accent)' }}>{previewCert.verificationCode}</span></div>
              <div><strong>Status:</strong> {previewCert.status}</div>
              <div><strong>Purpose:</strong> {previewCert.purpose}</div>
              <div><strong>Screening Result:</strong> {previewCert.autoScreeningNote}</div>
              {previewCert.reviewedBy && <div><strong>Reviewed By:</strong> {previewCert.reviewedBy}</div>}
              {previewCert.reviewNote && <div><strong>Review Note:</strong> {previewCert.reviewNote}</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
