function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function renderPaymentWebViewHtml({ payment, venueName, tableName, savedCards = [], apiBaseUrl }) {
  const savedCardsJson = safeJsonForScript(
    savedCards.map((c) => ({
      id: c.id,
      holder: c.card_holder,
      brand: c.card_brand,
      masked: c.masked_pan,
      expiry: `${c.expiry_month}/${c.expiry_year}`,
    }))
  );
  const safeVenueName = escapeHtml(venueName);
  const safeTableName = escapeHtml(tableName);
  const safePayerName =
    payment.payer_name && payment.payer_name !== 'Misafir' ? escapeHtml(payment.payer_name) : '';

  const modeLabels = {
    FULL: 'Tam Hesap Ödemesi (Tek Seferde)',
    EQUAL_SPLIT: 'Kişi Sayısına Bölünmüş Ödeme',
    ITEM_SPLIT: 'Seçili Ürünler Ödemesi',
    CUSTOM: 'Parçalı Özel Tutar Ödemesi',
  };

  const modeText = modeLabels[payment.payment_mode] || 'Hesap Ödemesi';

  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <title>QRMasa Güvenli 3D Secure Ödeme</title>
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
    body { margin: 0; background: #FAF8F5; color: #1C1917; padding: 16px; }
    .container { max-width: 440px; margin: 0 auto; }
    .badge-ssl { display: inline-flex; align-items: center; gap: 6px; background: #EAF3EC; color: #2D5A3C; font-size: 12px; font-weight: 700; padding: 6px 12px; border-radius: 999px; margin-bottom: 12px; border: 1px solid #C9DFCE; }
    .summary-card { background: #1C1917; color: #FAF8F5; border-radius: 16px; padding: 18px; margin-bottom: 16px; }
    .summary-venue { font-size: 13px; color: #C7C0B6; }
    .summary-mode { font-size: 15px; font-weight: 600; margin-top: 4px; color: #FAF8F5; }
    .summary-amount { font-size: 30px; font-weight: 800; margin-top: 10px; color: #F3D19C; font-variant-numeric: tabular-nums; }
    .panel { background: #FFFFFF; border-radius: 16px; padding: 18px; border: 1px solid #E6E1D8; }
    label { display: block; font-size: 12px; font-weight: 700; color: #57534E; margin-bottom: 6px; margin-top: 12px; }
    input[type="text"], input[type="tel"], input[type="password"] {
      width: 100%; padding: 12px 14px; border: 1.5px solid #CFC8BC; border-radius: 12px; font-size: 15px; outline: none; transition: border 0.2s; background: #FAF8F5; color: #1C1917;
    }
    input:focus { border-color: #2D4F3C; background: #FFFFFF; }
    .row { display: flex; gap: 12px; }
    .row > div { flex: 1; }
    .saved-card { border: 1.5px solid #E6E1D8; border-radius: 12px; padding: 12px; margin-bottom: 8px; cursor: pointer; display: flex; justify-content: space-between; align-items: center; }
    .saved-card.active { border-color: #2D4F3C; background: #ECF2EE; }
    .checkbox-row { display: flex; align-items: center; gap: 8px; margin-top: 14px; font-size: 13px; color: #57534E; }
    .guest-note { background: #ECF2EE; color: #1F3A2C; padding: 10px 12px; border-radius: 10px; font-size: 12px; font-weight: 600; margin-bottom: 12px; border: 1px solid #C9DFCE; }
    .demo-cards-box { margin-bottom: 14px; padding: 12px; border-radius: 12px; background: #FAF8F5; border: 1px solid #E6E1D8; }
    .demo-cards-title { font-size: 12px; font-weight: 700; color: #1C1917; margin-bottom: 8px; }
    .demo-card-item { display: flex; justify-content: space-between; align-items: center; padding: 9px 10px; border-radius: 10px; background: #FFFFFF; border: 1px solid #E6E1D8; margin-top: 6px; cursor: pointer; text-align: left; width: 100%; }
    .demo-card-item:hover { border-color: #2D4F3C; background: #ECF2EE; }
    .demo-card-bank { font-size: 12px; font-weight: 700; color: #1C1917; }
    .demo-card-meta { font-size: 11px; color: #6B655E; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .demo-card-use { font-size: 11px; font-weight: 700; color: #2D4F3C; white-space: nowrap; }
    .btn { width: 100%; border: none; border-radius: 12px; padding: 15px; font-size: 15px; font-weight: 700; cursor: pointer; margin-top: 18px; transition: opacity 0.2s; }
    .btn-primary { background: #2D4F3C; color: #FFFFFF; }
    .btn-secondary { background: #F2EFE9; color: #1C1917; margin-top: 10px; border: 1px solid #E6E1D8; }
    .btn:disabled { opacity: 0.6; cursor: not-allowed; }
    .error { background: #FCEEEE; color: #9E2A2B; padding: 10px 12px; border-radius: 10px; font-size: 13px; margin-top: 12px; display: none; border: 1px solid #E8BDBD; }
    .step-3ds { display: none; text-align: center; }
    .otp-hint { background: #FDF3E7; color: #9A4D14; padding: 10px; border-radius: 10px; font-size: 13px; margin: 12px 0; border: 1px solid #E9C89B; }
    .success-box { display: none; text-align: center; padding: 20px 8px; }
    .success-icon { width: 52px; height: 52px; border-radius: 26px; background: #EAF3EC; color: #2D5A3C; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 12px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="badge-ssl">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
      <span>256-Bit SSL ve 3D Secure Korumalı Ödeme</span>
    </div>

    <div class="summary-card">
      <div class="summary-venue">${safeVenueName}, ${safeTableName}</div>
      <div class="summary-mode">${modeText}</div>
      <div class="summary-amount">${Number(payment.amount).toFixed(2)} ₺</div>
    </div>

    <div class="panel" id="step-card">
      <div id="saved-cards-section" style="display:none; margin-bottom: 14px;">
        <div style="font-size:13px; font-weight:700; color:#57534E; margin-bottom:8px;">Kayıtlı Güvenli Kartlarım</div>
        <div id="saved-cards-list"></div>
        <div style="font-size:12px; color:#2D4F3C; cursor:pointer; font-weight:700; margin-top:6px;" onclick="selectNewCard()">+ Farklı bir kart kullan</div>
      </div>

      <div id="new-card-fields">
        ${
          !payment.user_id
            ? `<div class="guest-note">Misafir ödeme: Giriş yapmadan güvenli ödeme yapabilirsiniz.</div>`
            : ''
        }
        <div class="demo-cards-box">
          <div class="demo-cards-title">Deneme banka kartları (dokunarak doldur)</div>
          <button type="button" class="demo-card-item" onclick="fillDemoCard('Anadolu Deneme', '4543600000004242', '12/28', '123')">
            <div>
              <div class="demo-card-bank">Anadolu Bankası (Visa)</div>
              <div class="demo-card-meta">4543 6000 0000 4242 / 12/28 / CVV 123</div>
            </div>
            <span class="demo-card-use">Kullan</span>
          </button>
          <button type="button" class="demo-card-item" onclick="fillDemoCard('Marmara Test', '5400610000001111', '10/29', '456')">
            <div>
              <div class="demo-card-bank">Marmara Finans (Mastercard)</div>
              <div class="demo-card-meta">5400 6100 0000 1111 / 10/29 / CVV 456</div>
            </div>
            <span class="demo-card-use">Kullan</span>
          </button>
          <button type="button" class="demo-card-item" onclick="fillDemoCard('Bogazici Demo', '4022770000008888', '08/30', '789')">
            <div>
              <div class="demo-card-bank">Boğaziçi Bank (Visa)</div>
              <div class="demo-card-meta">4022 7700 0000 8888 / 08/30 / CVV 789</div>
            </div>
            <span class="demo-card-use">Kullan</span>
          </button>
        </div>

        <label>Kart Üzerindeki İsim</label>
        <input type="text" id="cardHolder" placeholder="AD SOYAD" value="${safePayerName}" />

        <label>Kart Numarası</label>
        <input type="tel" id="cardNumber" maxlength="19" placeholder="4543 6000 0000 4242" oninput="formatPan(this)" />

        <div class="row">
          <div>
            <label>Son Kullanma (AA/YY)</label>
            <input type="tel" id="expiry" maxlength="5" placeholder="12/28" oninput="formatExpiry(this)" />
          </div>
          <div>
            <label>CVV Güvenlik Kodu</label>
            <input type="password" id="cvv" maxlength="4" placeholder="***" />
          </div>
        </div>

        ${
          payment.user_id
            ? `<div class="checkbox-row">
          <input type="checkbox" id="saveCard" />
          <span>Kartımı PCI-DSS token ile güvenli kaydet</span>
        </div>`
            : ''
        }
      </div>

      <div class="error" id="cardError"></div>

      <button class="btn btn-primary" onclick="proceedTo3DS()">3D Secure Doğrulamaya Geç</button>
    </div>

    <div class="panel step-3ds" id="step-3ds">
      <h3 style="margin-top:0;">Banka 3D Secure Onayı</h3>
      <p style="font-size:13px; color:#475569;">Cep telefonunuza gönderilen 6 haneli tek kullanımlık doğrulama şifresini giriniz.</p>
      <div class="otp-hint">Demo Doğrulama Kodu: <strong>123456</strong></div>
      <input type="tel" id="otpCode" maxlength="6" value="123456" style="text-align:center; font-size:22px; letter-spacing:6px; font-weight:700;" />
      <div class="error" id="otpError"></div>
      <button class="btn btn-primary" id="confirmBtn" onclick="confirmPayment()">Ödemeyi Onayla (${Number(payment.amount).toFixed(2)} ₺)</button>
      <button class="btn btn-secondary" onclick="backToCard()">Geri Dön</button>
    </div>

    <div class="panel success-box" id="step-success">
      <div class="success-icon">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
      </div>
      <h3 style="margin:6px 0;">Ödeme başarıyla tamamlandı</h3>
      <p style="font-size:14px; color:#57534E;" id="txRefText"></p>
      <p style="font-size:12px; color:#6B655E;">Uygulamaya yönlendiriliyorsunuz...</p>
    </div>
  </div>

  <script>
    const savedCards = ${savedCardsJson};
    const checkoutToken = ${JSON.stringify(payment.checkout_token)};
    const confirmUrl = ${JSON.stringify(`${apiBaseUrl}/api/payments/webview/${payment.checkout_token}/confirm`)};
    let selectedSavedCardId = null;

    function initSavedCards() {
      if (!savedCards || savedCards.length === 0) return;
      document.getElementById('saved-cards-section').style.display = 'block';
      const list = document.getElementById('saved-cards-list');
      list.innerHTML = '';
      savedCards.forEach((c, idx) => {
        const div = document.createElement('div');
        div.className = 'saved-card' + (idx === 0 ? ' active' : '');
        const left = document.createElement('div');
        const brandEl = document.createElement('strong');
        brandEl.textContent = String(c.brand || '');
        left.appendChild(brandEl);
        left.appendChild(document.createTextNode(' ' + String(c.masked || '')));
        const metaEl = document.createElement('div');
        metaEl.style.fontSize = '11px';
        metaEl.style.color = '#6B655E';
        metaEl.textContent = String(c.holder || '') + ' (' + String(c.expiry || '') + ')';
        left.appendChild(metaEl);
        const right = document.createElement('div');
        right.textContent = 'Seçili';
        div.appendChild(left);
        div.appendChild(right);
        div.onclick = () => {
          selectedSavedCardId = c.id;
          document.querySelectorAll('.saved-card').forEach(el => el.classList.remove('active'));
          div.classList.add('active');
          document.getElementById('new-card-fields').style.display = 'none';
        };
        list.appendChild(div);
      });
      selectedSavedCardId = savedCards[0].id;
      document.getElementById('new-card-fields').style.display = 'none';
    }

    function selectNewCard() {
      selectedSavedCardId = null;
      document.querySelectorAll('.saved-card').forEach(el => el.classList.remove('active'));
      document.getElementById('new-card-fields').style.display = 'block';
    }

    function fillDemoCard(holder, number, expiry, cvv) {
      selectedSavedCardId = null;
      document.getElementById('cardHolder').value = holder;
      const panEl = document.getElementById('cardNumber');
      panEl.value = number;
      formatPan(panEl);
      document.getElementById('expiry').value = expiry;
      document.getElementById('cvv').value = cvv;
      showError('cardError', '');
    }

    function formatPan(input) {
      const digits = input.value.replace(/\\D/g, '').slice(0, 16);
      input.value = digits.replace(/(.{4})/g, '$1 ').trim();
    }

    function formatExpiry(input) {
      const digits = input.value.replace(/\\D/g, '').slice(0, 4);
      if (digits.length >= 3) {
        input.value = digits.slice(0, 2) + '/' + digits.slice(2);
      } else {
        input.value = digits;
      }
    }

    function showError(id, msg) {
      const el = document.getElementById(id);
      el.textContent = msg;
      el.style.display = msg ? 'block' : 'none';
    }

    function proceedTo3DS() {
      showError('cardError', '');
      if (!selectedSavedCardId) {
        const holder = document.getElementById('cardHolder').value.trim();
        const pan = document.getElementById('cardNumber').value.replace(/\\D/g, '');
        const exp = document.getElementById('expiry').value.trim();
        const cvv = document.getElementById('cvv').value.replace(/\\D/g, '');

        if (holder.length < 3) return showError('cardError', 'Lütfen kart üzerindeki ismi giriniz.');
        if (pan.length < 15) return showError('cardError', 'Lütfen geçerli 16 haneli kart numarası giriniz.');
        if (!/^\\d{2}\\/\\d{2}$/.test(exp)) return showError('cardError', 'Son kullanma tarihini AA/YY formatında giriniz.');
        if (cvv.length < 3) return showError('cardError', 'Lütfen 3 veya 4 haneli CVV kodunu giriniz.');
      }
      document.getElementById('step-card').style.display = 'none';
      document.getElementById('step-3ds').style.display = 'block';
    }

    function backToCard() {
      document.getElementById('step-3ds').style.display = 'none';
      document.getElementById('step-card').style.display = 'block';
    }

    async function confirmPayment() {
      showError('otpError', '');
      const otp = document.getElementById('otpCode').value.trim();
      if (otp !== '123456') {
        return showError('otpError', 'Hatalı 3D Secure kodu. Demo için 123456 giriniz.');
      }

      const btn = document.getElementById('confirmBtn');
      btn.disabled = true;
      btn.textContent = 'İşleniyor...';

      try {
        const payload = selectedSavedCardId
          ? { savedCardId: selectedSavedCardId, otpCode: otp }
          : {
              cardHolder: document.getElementById('cardHolder').value.trim(),
              cardNumber: document.getElementById('cardNumber').value.replace(/\\D/g, ''),
              expiry: document.getElementById('expiry').value.trim(),
              saveCard: Boolean(document.getElementById('saveCard')?.checked),
              otpCode: otp,
            };

        const res = await fetch(confirmUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Ödeme onaylanamadı.');
        }

        document.getElementById('step-3ds').style.display = 'none';
        document.getElementById('step-success').style.display = 'block';
        document.getElementById('txRefText').textContent = 'İşlem Referansı: ' + data.payment.transaction_ref;

        const eventPayload = JSON.stringify({
          type: 'PAYMENT_SUCCESS',
          payment: data.payment,
          billSummary: data.billSummary,
        });

        setTimeout(() => {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(eventPayload);
          }
          if (window.parent && window.parent !== window) {
            window.parent.postMessage(eventPayload, '*');
          }
        }, 900);
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Ödemeyi Onayla';
        showError('otpError', err.message);
      }
    }

    initSavedCards();
  </script>
</body>
</html>`;
}

module.exports = {
  renderPaymentWebViewHtml,
};
