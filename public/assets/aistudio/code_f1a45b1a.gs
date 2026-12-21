function doGet(e) {
  var template = HtmlService.createTemplateFromFile('Index');
  template.portal = e && e.parameter && e.parameter.portal ? e.parameter.portal : '';
  template.clientId = e && e.parameter && e.parameter.id ? e.parameter.id : '';
  return template.evaluate()
      .setTitle('GUNZ BILLING ENTERPRISE')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .setFaviconUrl('https://cdn.phototourl.com/free/2026-07-28-ccfc1138-757f-4bb3-a02a-1519734e1e27.png')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Mengambil kata sandi admin yang tersimpan di server.
 */
function getAdminPassword() {
  var scriptProperties = PropertiesService.getScriptProperties();
  return scriptProperties.getProperty('ADMIN_PASSWORD') || 'admin123';
}

/**
 * Memperbarui kata sandi sistem admin.
 */
function updateAdminPassword(newPassword) {
  try {
    if (!newPassword || newPassword.trim().length < 4) {
      return { success: false, error: "Sandi baru minimal harus 4 karakter!" };
    }
    PropertiesService.getScriptProperties().setProperty('ADMIN_PASSWORD', newPassword.trim());
    return { success: true };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * Membuka Spreadsheet Aktif dan memastikan struktur kolom Sheet1 sesuai skema (10 Kolom).
 */
function getTargetSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Sheet1");
  if (!sheet) {
    sheet = ss.insertSheet("Sheet1");
  }
  
  var headers = [["ID Pelanggan", "Nama Pelanggan", "Akun (IP/User)", "Paket Layanan", "Biaya Bulanan", "Tahun Periode", "No WhatsApp", "Tgl Pasang", "Data Bulanan (JSON)", "Tipe Akun"]];
  sheet.getRange(1, 1, 1, 10).setValues(headers);
  sheet.getRange(1, 1, 1, 10).setFontWeight("bold").setBackground("#f1f5f9");
  
  return sheet;
}

/**
 * Membuka atau membuat Sheet TiketGangguan untuk pencatatan & pelacakan tiket gangguan.
 */
function getTicketSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("TiketGangguan");
  if (!sheet) {
    sheet = ss.insertSheet("TiketGangguan");
    var headers = [["ID Tiket", "ID Pelanggan", "Nama Pelanggan", "Jenis Keluhan", "Tgl Lapor", "Status", "Keterangan", "Solusi / Catatan"]];
    sheet.getRange(1, 1, 1, 8).setValues(headers);
    sheet.getRange(1, 1, 1, 8).setFontWeight("bold").setBackground("#fee2e2");
  }
  return sheet;
}

/**
 * Membuka atau membuat Sheet LogAktivitas untuk audit trail tindakan admin.
 */
function getLogSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("LogAktivitas");
  if (!sheet) {
    sheet = ss.insertSheet("LogAktivitas");
    var headers = [["Waktu", "Aksi / Event", "ID Pelanggan", "Detail Keterangan", "Operator"]];
    sheet.getRange(1, 1, 1, 5).setValues(headers);
    sheet.getRange(1, 1, 1, 5).setFontWeight("bold").setBackground("#e2e8f0");
  }
  return sheet;
}

/**
 * Mencatat aktivitas sistem ke log spreadsheet.
 */
function recordActivityLog(action, clientId, details, operator) {
  try {
    var sheet = getLogSheet();
    var timeZone = Session.getScriptTimeZone();
    var nowStr = Utilities.formatDate(new Date(), timeZone, "yyyy-MM-dd HH:mm:ss");
    sheet.appendRow([nowStr, action, clientId || '-', details || '-', operator || 'Admin']);
    autoPurgeActivityLog(2000);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * Mengambil seluruh data pelanggan dari Sheet1.
 */
function getClientDatabase() {
  var sheet = getTargetSheet();
  var rows = sheet.getDataRange().getValues();
  var database = [];
  var timeZone = Session.getScriptTimeZone();
  
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0]) { 
      var monthsData = null;
      try {
        if(rows[i][8]) {
          monthsData = JSON.parse(rows[i][8]);
        }
      } catch(e) {
        monthsData = null;
      }

      var rawTgl = rows[i][7];
      var tglPasangStr = "";

      if (rawTgl instanceof Date) {
        tglPasangStr = Utilities.formatDate(rawTgl, timeZone, "yyyy-MM-dd");
      } else {
        tglPasangStr = String(rawTgl || '');
      }

      database.push({
        id: String(rows[i][0]),
        name: String(rows[i][1]),
        ip: String(rows[i][2]),
        package: String(rows[i][3]),
        price: Number(rows[i][4]) || 0,
        period: String(rows[i][5]),
        wa: String(rows[i][6] || ''),
        tglPasang: tglPasangStr,
        months: monthsData,
        tipeAkun: String(rows[i][9] || 'Static')
      });
    }
  }
  return database;
}

/**
 * Menyimpan data massal pelanggan ke Spreadsheet.
 */
function syncDatabaseToSheet(dataArray) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var sheet = getTargetSheet();
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet.getRange(2, 1, lastRow - 1, 10).clearContent();
    }
    
    if (dataArray && dataArray.length > 0) {
      var values = dataArray.map(function(c) {
        var monthsJsonString = c.months ? JSON.stringify(c.months) : "{}";
        return [
          c.id, 
          c.name, 
          c.ip, 
          c.package, 
          Number(c.price) || 0, 
          c.period || '', 
          c.wa || '', 
          c.tglPasang || '',
          monthsJsonString,
          c.tipeAkun || 'Static'
        ];
      });
      sheet.getRange(2, 1, values.length, 10).setValues(values);
    }
    recordActivityLog("SYNC_DATABASE", "-", "Sinkronisasi " + (dataArray ? dataArray.length : 0) + " pelanggan.", "Admin");
    return { success: true };
  } catch (err) {
    return { success: false, error: err.toString() };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Mengubah status bayar 1 bulan pelanggan secara instan (Quick-Pay).
 */
function quickUpdatePayment(clientId, monthName, status) {
  try {
    var sheet = getTargetSheet();
    var rows = sheet.getDataRange().getValues();
    
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(clientId)) {
        var monthsData = {};
        try {
          if (rows[i][8]) { monthsData = JSON.parse(rows[i][8]); }
        } catch(e) { monthsData = {}; }
        
        monthsData[monthName] = status;
        sheet.getRange(i + 1, 9).setValue(JSON.stringify(monthsData));
        
        recordActivityLog("UPDATE_BAYAR", clientId, "Bulan " + monthName + " diubah menjadi " + status, "Admin");
        return { success: true, updatedMonths: monthsData };
      }
    }
    return { success: false, error: "Pelanggan tidak ditemukan!" };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * Fungsi Tiket: Mengirim Tiket Keluhan Baru
 */
function submitTicket(ticketData) {
  try {
    var sheet = getTicketSheet();
    var timeZone = Session.getScriptTimeZone();
    var nowStr = Utilities.formatDate(new Date(), timeZone, "yyyy-MM-dd HH:mm:ss");
    var ticketId = "TKT-" + Math.floor(100000 + Math.random() * 900000);
    
    sheet.appendRow([
      ticketId,
      ticketData.clientId || '',
      ticketData.clientName || '',
      ticketData.jenisKeluhan || '',
      nowStr,
      'Menunggu',
      ticketData.keterangan || '',
      ''
    ]);
    
    recordActivityLog("SUBMIT_TIKET", ticketData.clientId, "Tiket " + ticketId + " (" + ticketData.jenisKeluhan + ") dibuat.", "User/Admin");

    var telegramText = "🚨 <b>TIKET GANGGUAN BARU</b> 🚨\n" +
                       "-------------------------------------\n" +
                       "<b>No Tiket:</b> " + ticketId + "\n" +
                       "<b>Pelanggan:</b> " + (ticketData.clientName || '-') + " (ID: " + (ticketData.clientId || '-') + ")\n" +
                       "<b>Keluhan:</b> " + (ticketData.jenisKeluhan || '-') + "\n" +
                       "<b>Detail:</b> " + (ticketData.keterangan || '-') + "\n" +
                       "<b>Waktu Lapor:</b> " + nowStr + "\n\n" +
                       "👉 <i>Harap teknisi segera mengecek lokasi/peta GIS!</i>";
                       
    sendTelegramMessage(telegramText);

    return { success: true, ticketId: ticketId };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * Fungsi Tiket: Mengambil semua tiket gangguan
 */
function getTickets() {
  try {
    var sheet = getTicketSheet();
    var rows = sheet.getDataRange().getValues();
    var tickets = [];
    
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0]) {
        tickets.push({
          ticketId: String(rows[i][0]),
          clientId: String(rows[i][1]),
          clientName: String(rows[i][2]),
          jenisKeluhan: String(rows[i][3]),
          tglLapor: String(rows[i][4]),
          status: String(rows[i][5] || 'Menunggu'),
          keterangan: String(rows[i][6] || ''),
          solusi: String(rows[i][7] || '')
        });
      }
    }
    return tickets;
  } catch(err) {
    return [];
  }
}

/**
 * Fungsi Tiket: Update Status Perbaikan Tiket
 */
function updateTicketStatus(ticketId, newStatus, solusi) {
  try {
    var sheet = getTicketSheet();
    var rows = sheet.getDataRange().getValues();
    
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(ticketId)) {
        sheet.getRange(i + 1, 6).setValue(newStatus);
        sheet.getRange(i + 1, 8).setValue(solusi || '');
        recordActivityLog("UPDATE_TIKET", String(rows[i][1]), "Tiket " + ticketId + " status " + newStatus, "Admin");
        return { success: true };
      }
    }
    return { success: false, error: "Tiket tidak ditemukan" };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * Cadangkan otomatis database pelanggan & tiket ke folder Google Drive.
 */
function createAutoDriveBackup() {
  try {
    var clients = getClientDatabase();
    var tickets = getTickets();
    var backupObj = {
      timestamp: new Date().toISOString(),
      clients: clients,
      tickets: tickets,
      config: JSON.parse(PropertiesService.getScriptProperties().getProperty('APP_CONFIG') || '{}')
    };
    
    var fileName = "GUNZ_Backup_" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd_HHmmss") + ".json";
    var file = DriveApp.createFile(fileName, JSON.stringify(backupObj, null, 2), MimeType.PLAIN_TEXT);
    
    recordActivityLog("BACKUP_DRIVE", "-", "Backup otomatis dibuat ID: " + file.getId(), "System");
    return { success: true, fileUrl: file.getUrl() };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * Mengirim pesan otomatis via WA Gateway API
 */
function sendWaGatewayApi(targetPhone, message, apiToken) {
  try {
    if (!apiToken) {
      var configStr = PropertiesService.getScriptProperties().getProperty('APP_CONFIG');
      if (configStr) {
        var cfg = JSON.parse(configStr);
        apiToken = cfg.waGatewayToken || '';
      }
    }
    if (!apiToken) return { success: false, error: "Token WA Gateway belum diatur!" };

    var url = "https://api.fonnte.com/send-message";
    var payload = { 'target': targetPhone, 'message': message };
    var options = {
      'method': 'post',
      'headers': { 'Authorization': apiToken },
      'payload': payload,
      'muteHttpExceptions': true
    };
    var response = UrlFetchApp.fetch(url, options);
    return { success: true, response: response.getContentText() };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

function getWebAppUrl() {
  return "https://voltra-net.blogspot.com/";
}

function saveAppConfig(configStr) {
  try {
    PropertiesService.getScriptProperties().setProperty('APP_CONFIG', configStr);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function getAppConfig() {
  return PropertiesService.getScriptProperties().getProperty('APP_CONFIG');
}

/**
 * Single Unified Handler HTTP POST untuk menerima data kiriman (Push Telemetry) dari Router MikroTik.
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return ContentService.createTextOutput(JSON.stringify({ success: false, error: "No post content" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    
    var contents = JSON.parse(e.postData.contents);
    
    if (contents.action === "push_telemetry") {
      var telemetry = {
        cpu: Number(contents.cpu) || 0,
        mem: Number(contents.mem) || 0,
        uptime: String(contents.uptime || "-"),
        rx: Number(contents.rx) || 0,
        tx: Number(contents.tx) || 0,
        onlineUsers: contents.onlineUsers || [],
        simpleQueues: contents.simpleQueues || [],
        queueTypes: contents.queueTypes || [],
        sosmedTraffic: contents.sosmedTraffic || {},
        lastUpdate: new Date().getTime(),
        isConnected: true
      };
      
      CacheService.getScriptCache().put("MIKROTIK_TELEMETRY", JSON.stringify(telemetry), 21600);
      
      var pendingCmds = getPendingMikrotikCommands();
      return ContentService.createTextOutput(JSON.stringify({ success: true, commands: pendingCmds }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    
    return ContentService.createTextOutput(JSON.stringify({ success: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch(err) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function getPendingMikrotikCommands() {
  var cache = CacheService.getScriptCache();
  var existing = cache.get("PENDING_CMDS");
  if (existing) {
    cache.remove("PENDING_CMDS");
    return JSON.parse(existing);
  }
  return [];
}

function addPendingMikrotikCommand(cmdObj) {
  var cache = CacheService.getScriptCache();
  var existing = cache.get("PENDING_CMDS");
  var cmds = existing ? JSON.parse(existing) : [];
  cmds.push(cmdObj);
  cache.put("PENDING_CMDS", JSON.stringify(cmds), 300);
}

function getMikrotikTelemetry() {
  try {
    var raw = CacheService.getScriptCache().get("MIKROTIK_TELEMETRY");
    if (raw) return JSON.parse(raw);
  } catch(e) {}
  return { cpu: 0, mem: 0, uptime: "Offline / Disconnected", rx: 0, tx: 0, lastUpdate: 0 };
}

function getMikrotikExtendedData() {
  try {
    var raw = CacheService.getScriptCache().get("MIKROTIK_TELEMETRY");
    if (raw) {
      var data = JSON.parse(raw);
      var now = new Date().getTime();
      data.isConnected = (now - data.lastUpdate) < 45000;
      return data;
    }
  } catch(e) {}
  
  return { 
    cpu: 0, mem: 0, uptime: "Offline", rx: 0, tx: 0, lastUpdate: 0, 
    isConnected: false, onlineUsers: [], simpleQueues: [], queueTypes: [], sosmedTraffic: {} 
  };
}

function syncODPUsedPorts() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetODP = ss.getSheetByName("Data_ODP");
  var sheetClient = ss.getSheetByName("Data_Klien");
  
  if (!sheetODP || !sheetClient) return;
  if (sheetODP.getLastRow() < 2) return;

  var odpRange = sheetODP.getRange(2, 1, sheetODP.getLastRow() - 1, 6);
  var odpValues = odpRange.getValues();
  
  var clientValues = [];
  if (sheetClient.getLastRow() > 1) {
    clientValues = sheetClient.getRange(2, 1, sheetClient.getLastRow() - 1, 6).getValues();
  }

  for (var i = 0; i < odpValues.length; i++) {
    var odpId = String(odpValues[i][0]).trim();
    if (!odpId) continue;

    var count = clientValues.filter(function(c) {
      return String(c[5]).trim() === odpId;
    }).length;

    odpValues[i][5] = count;
  }

  odpRange.setValues(odpValues);
}

function getGISData() {
  syncODPUsedPorts();

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var odpList = [];
  var clientList = [];

  var sheetODP = ss.getSheetByName("Data_ODP");
  if (sheetODP && sheetODP.getLastRow() > 1) {
    var dataODP = sheetODP.getRange(2, 1, sheetODP.getLastRow() - 1, 6).getValues();
    dataODP.forEach(function(r) {
      if (r[0]) {
        odpList.push({
          id: String(r[0]).trim(),
          name: r[1],
          lat: parseFloat(r[2]),
          lng: parseFloat(r[3]),
          totalPort: parseInt(r[4]) || 8,
          usedPort: parseInt(r[5]) || 0
        });
      }
    });
  }

  var sheetClient = ss.getSheetByName("Data_Klien");
  if (sheetClient && sheetClient.getLastRow() > 1) {
    var dataClient = sheetClient.getRange(2, 1, sheetClient.getLastRow() - 1, 6).getValues();
    dataClient.forEach(function(r) {
      if (r[0]) {
        clientList.push({
          name: r[0],
          ip: r[1],
          lat: parseFloat(r[2]),
          lng: parseFloat(r[3]),
          status: r[4] || 'ONLINE',
          odpId: String(r[5]).trim()
        });
      }
    });
  }

  return { odp: odpList, clients: clientList };
}

function saveGISLocation(payload) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    
    if (payload.type === 'ODP') {
      var sheetODP = ss.getSheetByName("Data_ODP") || ss.insertSheet("Data_ODP");
      if (sheetODP.getLastRow() === 0) {
        sheetODP.appendRow(["ID ODP", "Nama ODP", "Latitude", "Longitude", "Total Port", "Used Port"]);
      }
      var newOdpId = "ODP-" + Math.floor(1000 + Math.random() * 9000);
      sheetODP.appendRow([newOdpId, payload.name, payload.lat, payload.lng, payload.totalPort, 0]);
      
    } else if (payload.type === 'CLIENT') {
      var sheetClient = ss.getSheetByName("Data_Klien") || ss.insertSheet("Data_Klien");
      if (sheetClient.getLastRow() === 0) {
        sheetClient.appendRow(["Nama Klien", "IP Address", "Latitude", "Longitude", "Status", "ID ODP"]);
      }
      sheetClient.appendRow([payload.name, payload.ip, payload.lat, payload.lng, "ONLINE", payload.odpId]);
    }
    
    return { success: true };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

function updateGISItem(payload) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    
    if (payload.type === 'ODP') {
      var sheetODP = ss.getSheetByName("Data_ODP");
      var data = sheetODP.getDataRange().getValues();
      
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]).trim() === String(payload.id).trim()) {
          sheetODP.getRange(i + 1, 2).setValue(payload.name);
          sheetODP.getRange(i + 1, 3).setValue(payload.lat);
          sheetODP.getRange(i + 1, 4).setValue(payload.lng);
          sheetODP.getRange(i + 1, 5).setValue(payload.totalPort);
          return { success: true };
        }
      }
    } else if (payload.type === 'CLIENT') {
      var sheetClient = ss.getSheetByName("Data_Klien");
      var dataClient = sheetClient.getDataRange().getValues();
      var targetName = String(payload.originalName || payload.name).trim().toLowerCase();
      
      for (var j = 1; j < dataClient.length; j++) {
        var currentName = String(dataClient[j][0]).trim().toLowerCase();
        if (currentName === targetName) {
          sheetClient.getRange(j + 1, 1).setValue(payload.name);
          sheetClient.getRange(j + 1, 2).setValue(payload.ip);
          sheetClient.getRange(j + 1, 3).setValue(payload.lat);
          sheetClient.getRange(j + 1, 4).setValue(payload.lng);
          sheetClient.getRange(j + 1, 6).setValue(payload.odpId);
          return { success: true };
        }
      }
    }
    return { success: false, error: "Data tidak ditemukan" };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

function deleteGISItem(type, key) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheetName = (type === 'ODP') ? "Data_ODP" : "Data_Klien";
    var sheet = ss.getSheetByName(sheetName);
    
    if (!sheet) return { success: false, error: "Sheet tidak ditemukan" };
    
    var data = sheet.getDataRange().getValues();
    for (var i = data.length - 1; i >= 1; i--) {
      var currentKey = String(data[i][0]).trim().toLowerCase();
      if (currentKey === String(key).trim().toLowerCase()) {
        sheet.deleteRow(i + 1);
        return { success: true };
      }
    }
    
    return { success: false, error: "Data tidak ditemukan" };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

function sendTelegramMessage(message, customToken, customChatId) {
  try {
    var token = customToken;
    var chatId = customChatId;

    if (!token || !chatId) {
      var configStr = PropertiesService.getScriptProperties().getProperty('APP_CONFIG');
      if (configStr) {
        var cfg = JSON.parse(configStr);
        token = token || cfg.telegramBotToken || '';
        chatId = chatId || cfg.telegramChatId || '';
      }
    }

    if (!token || !chatId) {
      return { success: false, error: "Bot Token atau Chat ID Telegram belum diatur!" };
    }

    var url = "https://api.telegram.org/bot" + token + "/sendMessage";
    var payload = {
      'chat_id': chatId,
      'text': message,
      'parse_mode': 'HTML',
      'disable_web_page_preview': true
    };

    var options = {
      'method': 'post',
      'contentType': 'application/json',
      'payload': JSON.stringify(payload),
      'muteHttpExceptions': true
    };

    var response = UrlFetchApp.fetch(url, options);
    var json = JSON.parse(response.getContentText());

    return json.ok ? { success: true } : { success: false, error: json.description || "Gagal mengirim pesan Telegram" };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function testTelegramConnection(token, chatId) {
  var msg = "🤖 <b>GUNZ BILLING ENTERPRISE</b>\n\n✅ <b>Tes Notifikasi Berhasil!</b>\nSistem Telegram Bot Anda telah terhubung secara sempurna.";
  return sendTelegramMessage(msg, token, chatId);
}

function autoPurgeActivityLog(maxRows) {
  try {
    var limit = maxRows || 2000;
    var sheet = getLogSheet();
    var lastRow = sheet.getLastRow();
    var totalLogs = lastRow - 1;
    
    if (totalLogs > limit) {
      var rowsToDelete = totalLogs - limit;
      sheet.deleteRows(2, rowsToDelete);
      return { success: true, purgedRows: rowsToDelete };
    }
    return { success: true, purgedRows: 0 };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function paksaIzin() {
  UrlFetchApp.fetch("https://api.telegram.org");
  DriveApp.getRootFolder();
}

function getExpenseSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Pengeluaran");
  if (!sheet) {
    sheet = ss.insertSheet("Pengeluaran");
    var headers = [["ID Pengeluaran", "Tanggal", "Keterangan / Deskripsi", "Nominal (Rp)"]];
    sheet.getRange(1, 1, 1, 4).setValues(headers);
    sheet.getRange(1, 1, 1, 4).setFontWeight("bold").setBackground("#fee2e2");
  }
  return sheet;
}

function getExpenses() {
  try {
    var sheet = getExpenseSheet();
    var rows = sheet.getDataRange().getValues();
    var expenses = [];
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0]) {
        expenses.push({
          id: String(rows[i][0]),
          date: String(rows[i][1]),
          title: String(rows[i][2]),
          amount: Number(rows[i][3]) || 0
        });
      }
    }
    return expenses;
  } catch(e) {
    return [];
  }
}

function saveExpense(payload) {
  try {
    var sheet = getExpenseSheet();
    var expenseId = "EXP-" + Math.floor(100000 + Math.random() * 900000);
    
    sheet.appendRow([
      expenseId,
      payload.date,
      payload.title || payload.desc,
      Number(payload.amount) || 0
    ]);
    
    recordActivityLog("ADD_EXPENSE", "-", "Tambah Pengeluaran Rp " + payload.amount + " (" + (payload.title || payload.desc) + ")", "Admin");
    return { success: true, id: expenseId };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

function deleteExpense(expenseId) {
  try {
    var sheet = getExpenseSheet();
    var rows = sheet.getDataRange().getValues();
    
    for (var i = rows.length - 1; i >= 1; i--) {
      if (String(rows[i][0]).trim() === String(expenseId).trim()) {
        sheet.deleteRow(i + 1);
        recordActivityLog("DELETE_EXPENSE", "-", "Hapus Pengeluaran ID: " + expenseId, "Admin");
        return { success: true };
      }
    }
    return { success: false, error: "Data pengeluaran tidak ditemukan" };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

function executeIsolirClient(clientId, tipeAkun, ipOrUser, actionTarget) {
  try {
    var cmd = "";
    if (tipeAkun === "Static") {
      if (actionTarget === "ISOLIR") {
        cmd = '/ip firewall address-list add list="ISOLIR_GUNZ" address="' + ipOrUser + '" comment="ISOLIR ' + clientId + '"';
      } else {
        cmd = '/ip firewall address-list remove [find list="ISOLIR_GUNZ" address="' + ipOrUser + '"]';
      }
    } else if (tipeAkun === "PPPoE") {
      if (actionTarget === "ISOLIR") {
        cmd = '/ppp secret disable [find name="' + ipOrUser + '"]; /ppp active remove [find name="' + ipOrUser + '"]';
      } else {
        cmd = '/ppp secret enable [find name="' + ipOrUser + '"]';
      }
    } else if (tipeAkun === "Hotspot") {
      if (actionTarget === "ISOLIR") {
        cmd = '/ip hotspot user disable [find name="' + ipOrUser + '"]; /ip hotspot active remove [find user="' + ipOrUser + '"]';
      } else {
        cmd = '/ip hotspot user enable [find name="' + ipOrUser + '"]';
      }
    }
    
    addPendingMikrotikCommand({ type: "EXEC_COMMAND", command: cmd });
    recordActivityLog("ISOLIR_ACTION", clientId, actionTarget + " tipe " + tipeAkun + " (" + ipOrUser + ")", "Admin");
    return { success: true, message: "Perintah " + actionTarget + " dikirim ke MikroTik!" };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

function addSimpleQueueMikrotik(queueData) {
  try {
    var parentAttr = queueData.parent && queueData.parent !== 'none' ? ' parent="' + queueData.parent + '"' : '';
    var queueTypeAttr = queueData.queueType ? ' queue="' + queueData.queueType + '"' : '';
    
    var cmd = '/queue simple add name="' + queueData.name + '" target="' + queueData.target + '" max-limit="' + queueData.maxUpload + '/' + queueData.maxDownload + '"' + parentAttr + queueTypeAttr + ' comment="Added from GUNZ Billing"';
    
    addPendingMikrotikCommand({ type: "EXEC_COMMAND", command: cmd });
    recordActivityLog("ADD_QUEUE", queueData.target, "Simple Queue " + queueData.name + " (" + queueData.maxUpload + "/" + queueData.maxDownload + ")", "Admin");
    return { success: true, message: "Simple Queue sedang ditambahkan ke MikroTik!" };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}

function sendMikrotikControlCommand(action) {
  try {
    var cmd = "";
    if (action === "FLUSH_DNS") {
      cmd = "/ip dns cache flush";
    } else if (action === "RESTART_ROUTER") {
      cmd = "/system reboot";
    }
    
    addPendingMikrotikCommand({ type: "EXEC_COMMAND", command: cmd });
    recordActivityLog("ROUTER_CONTROL", "-", "Eksekusi " + action, "Admin");
    return { success: true, message: "Perintah " + action + " telah dikirim ke antrean MikroTik!" };
  } catch(err) {
    return { success: false, error: err.toString() };
  }
}