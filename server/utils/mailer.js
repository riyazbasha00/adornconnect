const net = require('net');
const tls = require('tls');
const crypto = require('crypto');
const { getInternalSmtpConfig, recordEmailLog } = require('../db');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatReadableDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(iso).slice(0, 16);
  }
}

function encodeSubjectUtf8(subject) {
  const s = String(subject || '').replace(/[\r\n]+/g, ' ').trim();
  return `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
}

function wrapHtmlShell({ heading, eyebrow = 'ADORN — SCAN & CLAIM', bodyHtml, footerNote = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#f4f2fb;font-family:Arial,Helvetica,sans-serif;color:#1e1b4b;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr>
      <td style="background:linear-gradient(135deg,#2e0d63,#6d28d9);padding:24px 28px;color:#ffffff;">
        <div style="font-size:11px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:#fde047;margin-bottom:6px;">${escapeHtml(eyebrow)}</div>
        <h1 style="margin:0;font-size:21px;line-height:1.3;color:#ffffff;">${escapeHtml(heading)}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:24px 28px;font-size:14px;line-height:1.6;color:#334155;">
        ${bodyHtml}
      </td>
    </tr>
    <tr>
      <td style="background:#f8fafc;padding:16px 28px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">
        ${footerNote || 'ADORN Innovations &bull; Dubai, UAE &bull; <a href="https://adornconnect.com" style="color:#5b21b6;text-decoration:none;font-weight:700;">adornconnect.com</a>'}
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function sendViaSmtp({ host, port, secure, user, pass, fromName, fromEmail, to, subject, text, html }) {
  return new Promise((resolve, reject) => {
    const cleanTo = String(to || '').trim();
    const cleanFrom = String(fromEmail || user || 'sales@adorn.ae').trim();
    if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanTo)) {
      return reject(new Error(`Invalid recipient email: ${cleanTo}`));
    }

    const messageId = `<${crypto.randomBytes(10).toString('hex')}@${(cleanFrom.split('@')[1] || 'adornconnect.com')}>`;
    const boundary = `=_ADORN_${crypto.randomBytes(8).toString('hex')}`;
    const safeText = String(text || '').replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
    const safeHtml = Buffer.from(String(html || ''), 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n');

    const rawMsg = [
      `From: "${String(fromName || 'ADORN').replace(/"/g, '')}" <${cleanFrom}>`,
      `To: <${cleanTo}>`,
      `Subject: ${encodeSubjectUtf8(subject)}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: ${messageId}`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      ``,
      `--${boundary}`,
      `Content-Type: text/plain; charset=UTF-8`,
      `Content-Transfer-Encoding: 8bit`,
      ``,
      safeText,
      ``,
      `--${boundary}`,
      `Content-Type: text/html; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      ``,
      safeHtml,
      `--${boundary}--`,
      `.`,
    ].join('\r\n');

    let socket = null;
    let settled = false;
    let buffer = '';
    const waiters = [];

    const fail = (err) => {
      if (settled) return;
      settled = true;
      if (socket && !socket.destroyed) socket.destroy();
      reject(err);
    };

    const readResponse = () => new Promise((res, rej) => {
      const checkBuffer = () => {
        const lines = buffer.split(/\r?\n/);
        // Keep incomplete last fragment in buffer
        const incomplete = lines.pop();
        let blockLines = [];
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (!line) continue;
          blockLines.push(line);
          if (/^\d{3}(?:\s|$)/.test(line)) {
            const remaining = lines.slice(i + 1).join('\r\n') + (incomplete !== undefined ? (lines.length > i + 1 ? '\r\n' : '') + incomplete : '');
            buffer = remaining;
            const code = parseInt(line.slice(0, 3), 10);
            res({ code, text: blockLines.join('\n') });
            return true;
          }
        }
        return false;
      };
      const done = checkBuffer();
      if (done) return;
      waiters.push({ checkBuffer, rej });
    });

    const attachListeners = (sock) => {
      sock.setTimeout(15000, () => fail(new Error('SMTP connection timed out')));
      sock.on('error', (err) => fail(err));
      sock.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        while (waiters.length > 0) {
          const next = waiters[0];
          const matched = next.checkBuffer();
          if (matched) {
            waiters.shift();
          } else {
            break;
          }
        }
      });
    };

    const sendCmd = async (cmd, expectedCodes) => {
      socket.write(`${cmd}\r\n`);
      const resp = await readResponse();
      if (!expectedCodes.includes(resp.code)) {
        throw new Error(`SMTP error (${resp.code}) for ${cmd.split(' ')[0]}: ${resp.text}`);
      }
      return resp;
    };

    const runSmtpSession = async () => {
      try {
        const greeting = await readResponse();
        if (greeting.code !== 220) {
          throw new Error(`Unexpected SMTP greeting (${greeting.code}): ${greeting.text}`);
        }
        let ehlo = await sendCmd('EHLO adornconnect.com', [250]);

        if (!secure && ehlo.text.toUpperCase().includes('STARTTLS')) {
          await sendCmd('STARTTLS', [220]);
          socket.removeAllListeners('data');
          socket.removeAllListeners('error');
          socket.removeAllListeners('timeout');
          socket = tls.connect({ socket, servername: host, rejectUnauthorized: true });
          await new Promise((r, j) => {
            socket.once('secureConnect', r);
            socket.once('error', j);
          });
          attachListeners(socket);
          ehlo = await sendCmd('EHLO adornconnect.com', [250]);
        }

        if (user && pass) {
          await sendCmd('AUTH LOGIN', [334]);
          await sendCmd(Buffer.from(user, 'utf8').toString('base64'), [334]);
          await sendCmd(Buffer.from(pass, 'utf8').toString('base64'), [235]);
        }

        await sendCmd(`MAIL FROM:<${cleanFrom}>`, [250]);
        await sendCmd(`RCPT TO:<${cleanTo}>`, [250, 251]);
        await sendCmd('DATA', [354]);
        socket.write(`${rawMsg}\r\n`);
        const dataResp = await readResponse();
        if (dataResp.code !== 250) {
          throw new Error(`SMTP DATA rejected (${dataResp.code}): ${dataResp.text}`);
        }
        socket.write('QUIT\r\n');
        if (!settled) {
          settled = true;
          socket.end();
          resolve({ messageId });
        }
      } catch (err) {
        fail(err);
      }
    };

    if (secure || Number(port) === 465) {
      socket = tls.connect({ host, port: Number(port) || 465, servername: host, rejectUnauthorized: true }, runSmtpSession);
      attachListeners(socket);
    } else {
      socket = net.connect({ host, port: Number(port) || 587 }, runSmtpSession);
      attachListeners(socket);
    }
  });
}

async function deliverAndLogEmail({ action, recipientRole, resellerId = '', resellerName = '', to, subject, text, html }) {
  const cleanTo = String(to || '').trim();
  if (!cleanTo) {
    return recordEmailLog({
      action,
      recipientRole,
      resellerId,
      resellerName,
      to: '(no email on record)',
      subject,
      status: 'Skipped (No Recipient Email)',
    });
  }

  const smtp = getInternalSmtpConfig();
  if (!smtp.host || !smtp.user || !smtp.pass) {
    return recordEmailLog({
      action,
      recipientRole,
      resellerId,
      resellerName,
      to: cleanTo,
      subject,
      status: 'Logged (Configure SMTP in Admin to Send Live)',
    });
  }

  try {
    const info = await sendViaSmtp({ ...smtp, to: cleanTo, subject, text, html });
    return recordEmailLog({
      action,
      recipientRole,
      resellerId,
      resellerName,
      to: cleanTo,
      subject,
      status: 'Sent',
      messageId: info.messageId,
    });
  } catch (err) {
    return recordEmailLog({
      action,
      recipientRole,
      resellerId,
      resellerName,
      to: cleanTo,
      subject,
      status: 'Failed',
      error: err.message || 'SMTP delivery failed',
    });
  }
}

async function sendTestEmail({ to, fromAppUrl = 'https://adornconnect.com' }) {
  const cleanTo = String(to || '').trim();
  if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanTo)) {
    return { ok: false, error: 'Please enter a valid destination email address.' };
  }
  const smtp = getInternalSmtpConfig();
  if (!smtp.host || !smtp.user || !smtp.pass) {
    return {
      ok: false,
      error: 'Please fill in SMTP Host, SMTP Username, and SMTP Password and save settings before sending a test email.',
    };
  }
  const subject = 'ADORN Scan & Claim — SMTP Email Test Successful';
  const html = wrapHtmlShell({
    heading: 'SMTP Email Configuration Verified',
    bodyHtml: `<p>Your ADORN Scan &amp; Claim email server is configured and sending live notifications cleanly.</p>
      <p><strong>SMTP Host:</strong> ${escapeHtml(smtp.host)}:${escapeHtml(smtp.port)}<br>
      <strong>From:</strong> ${escapeHtml(smtp.fromName)} &lt;${escapeHtml(smtp.fromEmail)}&gt;</p>
      <p><a href="${escapeHtml(fromAppUrl)}/admin" style="color:#5b21b6;font-weight:700;">Open ADORN Admin Dashboard &rarr;</a></p>`,
  });
  const text = `ADORN Scan & Claim SMTP test succeeded (${smtp.host}:${smtp.port}).`;
  const log = await deliverAndLogEmail({
    action: 'SMTP Test Email',
    recipientRole: 'ADORN Admin',
    to: cleanTo,
    subject,
    text,
    html,
  });
  if (log.status === 'Sent') {
    return { ok: true, log };
  }
  return { ok: false, error: log.error || log.status, log };
}

async function dispatchOfferClaimEmails({ claim, reseller, offer, customer, generatedCredentials, baseUrl = 'https://adornconnect.com' }) {
  const rCode = reseller?.code || reseller?.id || claim.resellerId;
  const rName = reseller?.name || claim.resellerName;
  const expiryStr = formatReadableDate(claim.expiresAt);
  const portalUrl = `${baseUrl}/customer-portal`;
  const resellerPortalUrl = `${baseUrl}/reseller-login`;
  const unsubUrl = customer?.unsubscribeToken ? `${baseUrl}/customer-portal?unsubscribe=${encodeURIComponent(customer.unsubscribeToken)}` : portalUrl;

  const jobs = [];

  // 1. Email to Customer
  if (claim.customerEmail) {
    const credsBlock = generatedCredentials
      ? `<div style="background:#f5f3ff;border:1px solid #ddd6fe;border-radius:10px;padding:12px 14px;margin:14px 0;">
          <strong style="color:#4c1d95;">Your Customer Portal Login:</strong><br>
          Username: <code>${escapeHtml(generatedCredentials.username)}</code> &nbsp;|&nbsp; Password: <code>${escapeHtml(generatedCredentials.password)}</code><br>
          <a href="${escapeHtml(portalUrl)}" style="color:#5b21b6;font-weight:700;">Open Customer Offer Portal &rarr;</a>
        </div>`
      : '';

    const custHtml = wrapHtmlShell({
      heading: `Your Offer Redemption Code: ${claim.code}`,
      bodyHtml: `<p>Hello <strong>${escapeHtml(claim.customerName)}</strong>,</p>
        <p>Thank you for scanning with <strong>${escapeHtml(rName)}</strong> (${escapeHtml(rCode)}). Show the unique single-use code below at the store counter to redeem your offer:</p>
        <div style="background:#2e0d63;color:#ffffff;border-radius:12px;padding:18px;text-align:center;margin:16px 0;">
          <div style="font-size:11px;letter-spacing:1.2px;color:#fde047;text-transform:uppercase;margin-bottom:6px;">Unique One-Time Redemption Code</div>
          <div style="font-size:24px;font-weight:900;letter-spacing:2px;font-family:monospace;">${escapeHtml(claim.code)}</div>
          <div style="font-size:12px;color:#e9d5ff;margin-top:6px;">Valid until ${escapeHtml(expiryStr)}</div>
        </div>
        <p><strong>Selected Offer:</strong> ${escapeHtml(offer?.spendLabel || claim.spendLabel)} — ${escapeHtml(offer?.title || claim.offerTitle)}<br>
        <strong>Authorized Store:</strong> ${escapeHtml(rName)} (${escapeHtml(rCode)})</p>
        ${credsBlock}`,
      footerNote: `Need to manage promotional preferences? <a href="${escapeHtml(unsubUrl)}" style="color:#5b21b6;">Manage preferences / Unsubscribe</a>.`,
    });

    const custText = `Hello ${claim.customerName},\n\nYour ADORN Scan & Claim Unique Code for ${rName} (${rCode}): ${claim.code}\nOffer: ${claim.spendLabel} - ${claim.offerTitle}\nValid Until: ${expiryStr}\n\nCustomer Portal: ${portalUrl}`;
    jobs.push(deliverAndLogEmail({
      action: 'Offer Claimed',
      recipientRole: 'Customer',
      resellerId: rCode,
      resellerName: rName,
      to: claim.customerEmail,
      subject: `Your ADORN Redemption Code (${claim.code}) — ${rName}`,
      text: custText,
      html: custHtml,
    }));
  }

  // 2. Email to Particular Reseller ONLY
  if (reseller?.email) {
    const rslHtml = wrapHtmlShell({
      heading: `New Customer Offer Claim (${claim.code})`,
      eyebrow: `${rName} (${rCode}) • Reseller Notification`,
      bodyHtml: `<p>Hello <strong>${escapeHtml(rName)}</strong> team,</p>
        <p>A customer has scanned your store&apos;s QR code and generated a single-use offer redemption code for your store:</p>
        <ul>
          <li><strong>Redemption Code:</strong> <code>${escapeHtml(claim.code)}</code></li>
          <li><strong>Selected Offer:</strong> ${escapeHtml(claim.spendLabel)} — ${escapeHtml(claim.offerTitle)}</li>
          <li><strong>Customer:</strong> ${escapeHtml(claim.customerName)} (${escapeHtml(claim.customerMobile)} &bull; ${escapeHtml(claim.customerEmail)})</li>
          <li><strong>Valid Until:</strong> ${escapeHtml(expiryStr)}</li>
        </ul>
        <p><a href="${escapeHtml(resellerPortalUrl)}" style="display:inline-block;padding:10px 20px;border-radius:999px;background:#4c1d95;color:#ffffff;text-decoration:none;font-weight:700;">Sign In to Verify &amp; Redeem &rarr;</a></p>`,
    });
    const rslText = `New customer offer claim at ${rName} (${rCode}):\nCode: ${claim.code}\nOffer: ${claim.spendLabel} - ${claim.offerTitle}\nCustomer: ${claim.customerName} (${claim.customerMobile}, ${claim.customerEmail})\nValid Until: ${expiryStr}\nVerify at: ${resellerPortalUrl}`;
    jobs.push(deliverAndLogEmail({
      action: 'Offer Claimed',
      recipientRole: 'Reseller',
      resellerId: rCode,
      resellerName: rName,
      to: reseller.email,
      subject: `[${rCode}] New Customer Offer Claim: ${claim.code}`,
      text: rslText,
      html: rslHtml,
    }));
  }

  // 3. Email to ADORN Admin
  const smtp = getInternalSmtpConfig();
  if (smtp.notifyEmail) {
    const adornHtml = wrapHtmlShell({
      heading: `Scan & Claim Alert: ${claim.code}`,
      eyebrow: 'ADORN Internal Alert',
      bodyHtml: `<p>A new Scan &amp; Claim offer redemption code was generated:</p>
        <ul>
          <li><strong>Reseller:</strong> ${escapeHtml(rName)} (${escapeHtml(rCode)})</li>
          <li><strong>Customer:</strong> ${escapeHtml(claim.customerName)}</li>
          <li><strong>Email:</strong> ${escapeHtml(claim.customerEmail)}</li>
          <li><strong>WhatsApp / Mobile:</strong> ${escapeHtml(claim.customerMobile)}</li>
          <li><strong>Offer:</strong> ${escapeHtml(claim.spendLabel)} — ${escapeHtml(claim.offerTitle)}</li>
          <li><strong>Redemption Code:</strong> <code>${escapeHtml(claim.code)}</code></li>
          <li><strong>Generated:</strong> ${escapeHtml(formatReadableDate(claim.generatedAt))}</li>
          <li><strong>Expires:</strong> ${escapeHtml(expiryStr)}</li>
          <li><strong>Marketing Consent:</strong> ${customer?.marketingConsent ? 'Opted In' : 'Not Opted In'}</li>
        </ul>`,
    });
    const adornText = `ADORN Scan & Claim Alert\nReseller: ${rName} (${rCode})\nCustomer: ${claim.customerName} | ${claim.customerEmail} | ${claim.customerMobile}\nOffer: ${claim.spendLabel} - ${claim.offerTitle}\nCode: ${claim.code}\nGenerated: ${claim.generatedAt}`;
    jobs.push(deliverAndLogEmail({
      action: 'Offer Claimed',
      recipientRole: 'ADORN',
      resellerId: rCode,
      resellerName: rName,
      to: smtp.notifyEmail,
      subject: `[ADORN Scan & Claim] ${rName} (${rCode}) — ${claim.code}`,
      text: adornText,
      html: adornHtml,
    }));
  }

  return Promise.all(jobs);
}

async function dispatchOfferRedeemedEmails({ claim, reseller, baseUrl = 'https://adornconnect.com' }) {
  const rCode = reseller?.code || reseller?.id || claim.resellerId;
  const rName = reseller?.name || claim.resellerName;
  const redeemedStr = formatReadableDate(claim.redeemedAt);
  const portalUrl = `${baseUrl}/customer-portal`;
  const smtp = getInternalSmtpConfig();
  const jobs = [];

  if (claim.customerEmail) {
    const html = wrapHtmlShell({
      heading: `Offer Redeemed: ${claim.code}`,
      bodyHtml: `<p>Hello <strong>${escapeHtml(claim.customerName)}</strong>,</p>
        <p>Your ADORN Scan &amp; Claim offer has been successfully redeemed at <strong>${escapeHtml(rName)}</strong> (${escapeHtml(rCode)}):</p>
        <ul>
          <li><strong>Redemption Code:</strong> <code>${escapeHtml(claim.code)}</code></li>
          <li><strong>Offer:</strong> ${escapeHtml(claim.spendLabel)} — ${escapeHtml(claim.offerTitle)}</li>
          <li><strong>Status:</strong> Redeemed</li>
          <li><strong>Redeemed At:</strong> ${escapeHtml(redeemedStr)}</li>
        </ul>
        <p><a href="${escapeHtml(portalUrl)}" style="color:#5b21b6;font-weight:700;">View your codes in the Customer Portal &rarr;</a></p>`,
    });
    jobs.push(deliverAndLogEmail({
      action: 'Offer Redeemed',
      recipientRole: 'Customer',
      resellerId: rCode,
      resellerName: rName,
      to: claim.customerEmail,
      subject: `Offer Redeemed (${claim.code}) at ${rName} — ADORN`,
      text: `Your code ${claim.code} for ${claim.offerTitle} was redeemed at ${rName} on ${redeemedStr}.`,
      html,
    }));
  }

  if (reseller?.email) {
    const html = wrapHtmlShell({
      heading: `Redemption Confirmed: ${claim.code}`,
      eyebrow: `${rName} (${rCode}) • Store Receipt`,
      bodyHtml: `<p>Offer code <code>${escapeHtml(claim.code)}</code> was marked <strong>Redeemed</strong> at your store.</p>
        <ul>
          <li><strong>Customer:</strong> ${escapeHtml(claim.customerName)} (${escapeHtml(claim.customerMobile)})</li>
          <li><strong>Offer:</strong> ${escapeHtml(claim.spendLabel)} — ${escapeHtml(claim.offerTitle)}</li>
          <li><strong>Redeemed By:</strong> ${escapeHtml(claim.redeemedBy || 'Store Representative')}</li>
          <li><strong>Time:</strong> ${escapeHtml(redeemedStr)}</li>
        </ul>`,
    });
    jobs.push(deliverAndLogEmail({
      action: 'Offer Redeemed',
      recipientRole: 'Reseller',
      resellerId: rCode,
      resellerName: rName,
      to: reseller.email,
      subject: `[${rCode}] Offer Redeemed: ${claim.code}`,
      text: `Code ${claim.code} (${claim.offerTitle}) for ${claim.customerName} was marked Redeemed by ${claim.redeemedBy || 'Store Rep'} at ${redeemedStr}.`,
      html,
    }));
  }

  if (smtp.notifyEmail) {
    const html = wrapHtmlShell({
      heading: `Code Redeemed at ${rName}: ${claim.code}`,
      eyebrow: 'ADORN Redemption Audit',
      bodyHtml: `<p><strong>Reseller:</strong> ${escapeHtml(rName)} (${escapeHtml(rCode)})<br>
        <strong>Code:</strong> <code>${escapeHtml(claim.code)}</code><br>
        <strong>Offer:</strong> ${escapeHtml(claim.spendLabel)} — ${escapeHtml(claim.offerTitle)}<br>
        <strong>Customer:</strong> ${escapeHtml(claim.customerName)} (${escapeHtml(claim.customerEmail)} / ${escapeHtml(claim.customerMobile)})<br>
        <strong>Redeemed By:</strong> ${escapeHtml(claim.redeemedBy || 'Store Representative')} at ${escapeHtml(redeemedStr)}</p>`,
    });
    jobs.push(deliverAndLogEmail({
      action: 'Offer Redeemed',
      recipientRole: 'ADORN',
      resellerId: rCode,
      resellerName: rName,
      to: smtp.notifyEmail,
      subject: `[ADORN Redeemed] ${rName} (${rCode}) — ${claim.code}`,
      text: `Code ${claim.code} redeemed at ${rName} (${rCode}) for ${claim.customerName} at ${redeemedStr}.`,
      html,
    }));
  }

  return Promise.all(jobs);
}

async function dispatchResellerAccountEmails({ actionType, reseller, plainPassword = '', baseUrl = 'https://adornconnect.com' }) {
  if (!reseller) return [];
  const rCode = reseller.code || reseller.id;
  const rName = reseller.name;
  const loginUrl = `${baseUrl}/reseller-login`;
  const qrPageUrl = `${baseUrl}/reseller/${encodeURIComponent(rCode)}`;
  const smtp = getInternalSmtpConfig();
  const jobs = [];

  if (reseller.email) {
    const passRow = plainPassword
      ? `<br><strong>Password:</strong> <code>${escapeHtml(plainPassword)}</code>`
      : '';
    const portalBlock = reseller.portalUsername
      ? `<div style="background:#f5f3ff;border:1px solid #ddd6fe;border-radius:10px;padding:12px 14px;margin:14px 0;">
          <strong>Reseller Partner Portal Login:</strong><br>
          <strong>Username:</strong> <code>${escapeHtml(reseller.portalUsername)}</code> (or <code>${escapeHtml(rCode)}</code>)${passRow}<br>
          <a href="${escapeHtml(loginUrl)}" style="color:#5b21b6;font-weight:700;">Open Reseller Portal Login &rarr;</a>
        </div>`
      : '';

    const html = wrapHtmlShell({
      heading: `${rName} — Authorized Reseller Account ${actionType}`,
      eyebrow: `ADORN Partner Notification • ${rCode}`,
      bodyHtml: `<p>Hello <strong>${escapeHtml(rName)}</strong> team,</p>
        <p>Your ADORN Authorized Reseller profile has been <strong>${escapeHtml(actionType.toLowerCase())}</strong>.</p>
        <p><strong>Reseller ID:</strong> ${escapeHtml(rCode)} &bull; <strong>Status:</strong> ${escapeHtml(reseller.status || 'Active')}<br>
        <strong>Scan &amp; Claim Store URL:</strong> <a href="${escapeHtml(qrPageUrl)}" style="color:#5b21b6;">${escapeHtml(qrPageUrl)}</a></p>
        ${portalBlock}`,
    });
    jobs.push(deliverAndLogEmail({
      action: `Reseller ${actionType}`,
      recipientRole: 'Reseller',
      resellerId: rCode,
      resellerName: rName,
      to: reseller.email,
      subject: `ADORN Reseller Portal ${actionType} — ${rName} (${rCode})`,
      text: `Your ADORN Reseller account (${rName} / ${rCode}) was ${actionType.toLowerCase()}.\nPortal Login: ${loginUrl}\nUsername: ${reseller.portalUsername || rCode}${plainPassword ? `\nPassword: ${plainPassword}` : ''}`,
      html,
    }));
  }

  if (smtp.notifyEmail) {
    const html = wrapHtmlShell({
      heading: `Reseller ${actionType}: ${rName} (${rCode})`,
      eyebrow: 'ADORN Admin Audit',
      bodyHtml: `<p>Reseller account <strong>${escapeHtml(rName)}</strong> (${escapeHtml(rCode)}) was ${escapeHtml(actionType.toLowerCase())}.</p>
        <p><strong>Email:</strong> ${escapeHtml(reseller.email || '—')} &bull; <strong>Status:</strong> ${escapeHtml(reseller.status || 'Active')}<br>
        <strong>Portal Username:</strong> ${escapeHtml(reseller.portalUsername || 'Not configured')}</p>`,
    });
    jobs.push(deliverAndLogEmail({
      action: `Reseller ${actionType}`,
      recipientRole: 'ADORN',
      resellerId: rCode,
      resellerName: rName,
      to: smtp.notifyEmail,
      subject: `[ADORN Reseller ${actionType}] ${rName} (${rCode})`,
      text: `Reseller ${rName} (${rCode}) was ${actionType.toLowerCase()}. Portal username: ${reseller.portalUsername || 'None'}.`,
      html,
    }));
  }

  return Promise.all(jobs);
}

async function dispatchMarketingConsentEmails({ customer, optedIn, baseUrl = 'https://adornconnect.com' }) {
  if (!customer) return [];
  const smtp = getInternalSmtpConfig();
  const statusLabel = optedIn ? 'Subscribed (Opted In)' : 'Unsubscribed';
  const portalUrl = `${baseUrl}/customer-portal`;
  const jobs = [];

  if (customer.email) {
    const html = wrapHtmlShell({
      heading: optedIn ? 'Promotional Updates Enabled' : 'Unsubscribed from Promotional Updates',
      bodyHtml: `<p>Hello <strong>${escapeHtml(customer.fullName)}</strong>,</p>
        <p>Your ADORN promotional communication preference has been updated to: <strong>${escapeHtml(statusLabel)}</strong>.</p>
        <p>You can update your preference anytime in the <a href="${escapeHtml(portalUrl)}" style="color:#5b21b6;font-weight:700;">Customer Offer Portal</a>.</p>`,
    });
    jobs.push(deliverAndLogEmail({
      action: 'Marketing Preference Updated',
      recipientRole: 'Customer',
      resellerId: customer.registeredResellerId || '',
      resellerName: customer.registeredResellerName || '',
      to: customer.email,
      subject: `ADORN Communication Preferences — ${statusLabel}`,
      text: `Your ADORN marketing preference has been updated to: ${statusLabel}.`,
      html,
    }));
  }

  if (smtp.notifyEmail) {
    const html = wrapHtmlShell({
      heading: `Customer Marketing ${statusLabel}`,
      eyebrow: 'ADORN Consent Audit',
      bodyHtml: `<p><strong>Customer:</strong> ${escapeHtml(customer.fullName)} (${escapeHtml(customer.email)})<br>
        <strong>Status:</strong> ${escapeHtml(statusLabel)}<br>
        <strong>Registered Store:</strong> ${escapeHtml(customer.registeredResellerName || '—')} (${escapeHtml(customer.registeredResellerId || '—')})</p>`,
    });
    jobs.push(deliverAndLogEmail({
      action: 'Marketing Preference Updated',
      recipientRole: 'ADORN',
      resellerId: customer.registeredResellerId || '',
      resellerName: customer.registeredResellerName || '',
      to: smtp.notifyEmail,
      subject: `[ADORN Consent] ${customer.fullName} — ${statusLabel}`,
      text: `Customer ${customer.fullName} (${customer.email}) updated marketing consent to ${statusLabel}.`,
      html,
    }));
  }

  return Promise.all(jobs);
}

module.exports = {
  sendTestEmail,
  dispatchOfferClaimEmails,
  dispatchOfferRedeemedEmails,
  dispatchResellerAccountEmails,
  dispatchMarketingConsentEmails,
};
