  import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
  import {
      getDatabase,
      ref,
      set,
      push,
      onValue,
      remove
  } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-database.js";

  // Firebase Setup
  const firebaseConfig = {
      apiKey: "AIzaSyCFt-2b4p-ZNipxdREf3QsNIpovDbhwnHw",
      authDomain: "ali22-603de.firebaseapp.com",
      projectId: "ali22-603de",
      storageBucket: "ali22-603de.firebasestorage.app",
      messagingSenderId: "890888190886",
      appId: "1:890888190886:web:1cb51381769a0a20752d67",
      measurementId: "G-T3BYJVDD4N"
  };

  let db = null;
  try {
      const app = initializeApp(firebaseConfig);
      db = getDatabase(app);
  } catch (e) {
      console.warn("Firebase Init fallback to Local State:", e);
  }

  // App Constants & Academic Calendar Scope
  const START_DATE = new Date('2026-09-20T00:00:00');
  const END_DATE = new Date('2027-06-30T00:00:00');
  const WEEK_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const WORK_DAYS_INDICES = [0, 1, 2, 3]; // الأحد إلى الأربعاء (أيام الجامعة)

  // Caches
  let attendanceCache = {};
  let paymentsCache = {};
  let activeNoteDateKey = null;
  let pendingConfirmAction = null;

  // Toast Notification System (Replaces Alert)
  window.showToast = function(message, type = 'info') {
      const container = document.getElementById('toast-container');
      const toast = document.createElement('div');
      toast.className = `toast-item toast-${type}`;

      let iconClass = 'fa-info-circle';
      if (type === 'success') iconClass = 'fa-circle-check';
      if (type === 'error') iconClass = 'fa-triangle-exclamation';
      if (type === 'warning') iconClass = 'fa-bell';

      toast.innerHTML = `<i class="fa-solid ${iconClass}"></i><span>${message}</span>`;
      container.appendChild(toast);

      setTimeout(() => {
          toast.style.opacity = '0';
          toast.style.transform = 'translateX(-100%)';
          setTimeout(() => toast.remove(), 300);
      }, 3500);
  };

  // Custom Confirm Dialog Modal (Replaces confirm)
  window.showConfirmModal = function(title, desc, onConfirm) {
      const modal = document.getElementById('confirm-modal');
      const content = modal.querySelector('.modal-content');
      document.getElementById('confirm-modal-title').textContent = title;
      document.getElementById('confirm-modal-desc').textContent = desc;

      pendingConfirmAction = onConfirm;
      modal.classList.remove('hidden');
      setTimeout(() => {
          content.classList.remove('scale-95', 'opacity-0');
          content.classList.add('scale-100', 'opacity-100');
      }, 10);
  };

  function closeConfirmModal() {
      const modal = document.getElementById('confirm-modal');
      const content = modal.querySelector('.modal-content');
      content.classList.remove('scale-100', 'opacity-100');
      content.classList.add('scale-95', 'opacity-0');
      setTimeout(() => {
          modal.classList.add('hidden');
          pendingConfirmAction = null;
      }, 200);
  }

  // Theme Switcher
  function setupTheme() {
      const themeBtn = document.getElementById('theme-toggle-btn');
      const themeText = document.getElementById('theme-btn-text');
      const icon = themeBtn.querySelector('i');

      function applyTheme(isDark) {
          if (isDark) {
              document.body.classList.add('dark-mode');
              themeText.textContent = 'الوضع الفاتح';
              icon.className = 'fa-solid fa-sun text-amber-400';
          } else {
              document.body.classList.remove('dark-mode');
              themeText.textContent = 'الوضع الداكن';
              icon.className = 'fa-solid fa-moon text-amber-300';
          }
      }

      const savedDark = localStorage.getItem('univ_dark_mode') === 'true';
      applyTheme(savedDark);

      themeBtn.onclick = () => {
          const nextDark = !document.body.classList.contains('dark-mode');
          localStorage.setItem('univ_dark_mode', nextDark);
          applyTheme(nextDark);
          showToast(nextDark ? "تم تفعيل الوضع الداكن" : "تم تفعيل الوضع الفاتح", "info");
      };
  }

  // Date Helpers
  function formatDateForDisplay(date) {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}/${m}/${d}`;
  }

  function formatDateForKey(date) {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
  }

  // Generate Academic Attendance Table
  function buildAttendanceTable() {
      const tbody = document.querySelector('#attendance-table tbody');
      tbody.innerHTML = '';
      let currentDate = new Date(START_DATE);

      while (currentDate <= END_DATE) {
          const dayIndex = currentDate.getDay();

          if (WORK_DAYS_INDICES.includes(dayIndex)) {
              const dateDisplay = formatDateForDisplay(currentDate);
              const dateKey = formatDateForKey(currentDate);
              const dayName = WEEK_DAYS[dayIndex];

              const tr = document.createElement('tr');
              tr.id = `day-${dateKey}`;
              tr.setAttribute('data-datekey', dateKey);
              tr.setAttribute('data-month', String(currentDate.getMonth() + 1).padStart(2, '0'));

              tr.innerHTML = `
                        <td class="font-mono text-xs font-semibold">${dateDisplay}</td>
                        <td class="font-bold text-xs text-blue-600 dark:text-blue-400">${dayName}</td>
                        <td class="text-center">
                            <input type="checkbox" data-date="${dateKey}" data-type="in" class="attendance-check check-in-input" onchange="window.handleAttendanceChange('${dateKey}')">
                        </td>
                        <td class="text-center">
                            <input type="checkbox" data-date="${dateKey}" data-type="out" class="attendance-check check-out-input" onchange="window.handleAttendanceChange('${dateKey}')">
                        </td>
                        <td class="status-cell">
                            <span class="badge-status badge-holiday"><i class="fa-solid fa-minus"></i> غير مسجل</span>
                        </td>
                        <td class="note-cell">
                            <button onclick="window.openNoteModal('${dateKey}')" class="text-xs text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 transition flex items-center gap-1 font-semibold">
                                <i class="fa-regular fa-pen-to-square"></i>
                                <span class="note-preview">إضافة..</span>
                            </button>
                        </td>
                    `;

              tbody.appendChild(tr);
          }

          currentDate.setDate(currentDate.getDate() + 1);
      }
  }

  // Handle Checkbox Changes
  window.handleAttendanceChange = function(dateKey) {
      const row = document.getElementById(`day-${dateKey}`);
      if (!row) return;

      const checkIn = row.querySelector('.check-in-input').checked;
      const checkOut = row.querySelector('.check-out-input').checked;
      const existingNote = attendanceCache[dateKey] ? attendanceCache[dateKey].note : '';


      const payload = { in: checkIn,
          out: checkOut,
          note: existingNote,
          updatedAt: Date.now()
      };

      // Local cache update
      attendanceCache[dateKey] = payload;

      if (db) {
          set(ref(db, `attendance/${dateKey}`), payload)
              .then(() => showToast("تم تحديث حالة الحضور", "success"))
              .catch(err => {
                  console.error("Firebase error:", err);
                  showToast("تعذر الاتصال بالخادم، تم الحفظ محلياً", "warning");
              });
      } else {
          localStorage.setItem('univ_attendance_cache', JSON.stringify(attendanceCache));
          showToast("تم التحديث بنجاح (وضع محلي)", "success");
      }

      updateSingleRowUI(dateKey, payload);
      recalculateMetrics();
  };

  // Update Single Row UI
  function updateSingleRowUI(dateKey, record) {
      const row = document.getElementById(`day-${dateKey}`);
      if (!row) return;

      const checkInEl = row.querySelector('.check-in-input');
      const checkOutEl = row.querySelector('.check-out-input');
      const statusCell = row.querySelector('.status-cell');
      const notePreview = row.querySelector('.note-preview');

      if (checkInEl) checkInEl.checked = !!record.in;
      if (checkOutEl) checkOutEl.checked = !!record.out;

      // Status Badge
      if (record.in && record.out) {
          statusCell.innerHTML = `<span class="badge-status badge-complete"><i class="fa-solid fa-check"></i> دوام كامل</span>`;
      } else if (record.in || record.out) {
          statusCell.innerHTML = `<span class="badge-status badge-partial"><i class="fa-solid fa-clock opacity-80"></i> نصف دوام</span>`;
      } else if (record.in === false && record.out === false) {
          statusCell.innerHTML = `<span class="badge-status badge-absent"><i class="fa-solid fa-xmark"></i> غياب</span>`;
      } else {
          statusCell.innerHTML = `<span class="badge-status badge-holiday"><i class="fa-solid fa-minus"></i> غير مسجل</span>`;
      }

      // Note Badge
      if (record.note && record.note.trim() !== '') {
          notePreview.innerHTML = `<span class="bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded text-[10px] font-bold truncate max-w-[100px] inline-block align-middle">${record.note}</span>`;
      } else {
          notePreview.textContent = 'إضافة..';
      }
  }

  // Recalculate Dashboard Stats & Progress Bar
  function recalculateMetrics() {
      let yearlyCompleted = 0;
      let monthlyCompleted = 0;
      let elapsedWorkdaysCount = 0;

      const today = new Date();
      const todayStr = formatDateForKey(today);
      const currentMonthStr = String(today.getMonth() + 1).padStart(2, '0');

      const rows = document.querySelectorAll('#attendance-table tbody tr');
      rows.forEach(tr => {
          const dateKey = tr.getAttribute('data-datekey');
          const rec = attendanceCache[dateKey] || {};

          // Lock past rows if needed or keep editable
          if (dateKey <= todayStr) {
              elapsedWorkdaysCount++;
          }

          if (rec.in && rec.out) {
              yearlyCompleted++;
              if (tr.getAttribute('data-month') === currentMonthStr) {
                  monthlyCompleted++;
              }
          }
      });

      // Update DOM Stats
      document.getElementById('monthly-attendance').innerHTML = `${monthlyCompleted} <span class="text-sm font-medium text-muted-custom">أيام</span>`;
      document.getElementById('yearly-attendance').innerHTML = `${yearlyCompleted} <span class="text-sm font-medium text-muted-custom">أيام</span>`;

      // Calculate Progress Bar %
      const targetBase = elapsedWorkdaysCount > 0 ? elapsedWorkdaysCount : 1;
      let percentage = Math.round((yearlyCompleted / targetBase) * 100);
      if (percentage > 100) percentage = 100;

      document.getElementById('attendance-rate-percentage').textContent = `${percentage}%`;
      document.getElementById('attendance-rate-ratio').textContent = `${yearlyCompleted} من ${elapsedWorkdaysCount} يوم منقضٍ`;

      const progressBar = document.getElementById('attendance-progress-bar');
      progressBar.style.width = `${percentage}%`;

      // Color grading progress bar based on rate
      if (percentage < 50) {
          progressBar.className = "bg-gradient-to-r from-red-500 to-amber-500 h-full rounded-full transition-all duration-700";
      } else if (percentage < 80) {
          progressBar.className = "bg-gradient-to-r from-amber-500 to-blue-500 h-full rounded-full transition-all duration-700";
      } else {
          progressBar.className = "bg-gradient-to-r from-blue-500 to-emerald-500 h-full rounded-full transition-all duration-700";
      }
  }

  // Notes Modal Setup
  window.openNoteModal = function(dateKey) {
      activeNoteDateKey = dateKey;
      document.getElementById('note-modal-date').textContent = dateKey;
      const existingNote = attendanceCache[dateKey] ? attendanceCache[dateKey].note : '';
      document.getElementById('note-text-input').value = currentNote;

      const modal = document.getElementById('note-modal');
      const content = modal.querySelector('.modal-content');
      modal.classList.remove('hidden');
      setTimeout(() => {
          content.classList.remove('scale-95', 'opacity-0');
          content.classList.add('scale-100', 'opacity-100');
      }, 10);
  };

  function closeNoteModal() {
      const modal = document.getElementById('note-modal');
      const content = modal.querySelector('.modal-content');
      content.classList.remove('scale-100', 'opacity-100');
      content.classList.add('scale-95', 'opacity-0');
      setTimeout(() => {
          modal.classList.add('hidden');
          activeNoteDateKey = null;
      }, 200);
  }

  function setupNoteModalListeners() {
      document.getElementById('close-note-modal').onclick = closeNoteModal;
      document.getElementById('cancel-note-btn').onclick = closeNoteModal;

      document.getElementById('save-note-btn').onclick = () => {
          if (!activeNoteDateKey) return;
          const noteText = document.getElementById('note-text-input').value.trim();

          const existing = attendanceCache[activeNoteDateKey] || { in: false, out: false };
          existing.note = noteText;
          existing.updatedAt = Date.now();

          attendanceCache[activeNoteDateKey] = existing;

          if (db) {
              set(ref(db, `attendance/${activeNoteDateKey}`), existing)
                  .then(() => showToast("تم حفظ الملاحظة بنجاح", "success"))
                  .catch(() => showToast("حفظ محلي فقط", "warning"));
          } else {
              localStorage.setItem('univ_attendance_cache', JSON.stringify(attendanceCache));
              showToast("تم الحفظ محلياً", "success");
          }

          updateSingleRowUI(activeNoteDateKey, existing);
          closeNoteModal();
      };
  }

  // Payments Logic
  function addPaymentRecord() {
      const dateVal = document.getElementById('payment-date').value;
      const monthVal = document.getElementById('payment-month').value;
      const amountVal = document.getElementById('payment-amount').value.trim();

      if (!dateVal || !monthVal || !amountVal || isNaN(amountVal) || Number(amountVal) <= 0) {
          showToast("يرجى ملء جميع حقول الدفع بمبالغ صحيحة", "warning");
          return;
      }

      const paymentObj = {
          date: dateVal,
          month: monthVal,
          amount: Number(amountVal),
          createdAt: Date.now()
      };

      if (db) {
          push(ref(db, 'payments'), paymentObj)
              .then(() => showToast("تم تسجيل الدفعة المالية بنجاح", "success"))
              .catch(() => showToast("تعذر تسجيل الدفعة في السيرفر", "error"));
      } else {
          const localKey = 'pay_' + Date.now();
          paymentsCache[localKey] = paymentObj;
          localStorage.setItem('univ_payments_cache', JSON.stringify(paymentsCache));
          renderPaymentsTable();
          showToast("تم التسجيل محلياً", "success");
      }

      document.getElementById('payment-amount').value = '';
  }

  function renderPaymentsTable() {
      const tbody = document.querySelector('#payment-table tbody');
      tbody.innerHTML = '';

      const keys = Object.keys(paymentsCache);
      let totalSum = 0;

      if (keys.length === 0) {
          tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted-custom py-6">لا توجد سجلات دفع مسجلة حتى الآن</td></tr>`;
          document.getElementById('total-paid-amount').textContent = '0 د.ع';
          document.getElementById('total-payments-count').textContent = 'سجلات المدفوعات المسجلة: 0';
          return;
      }

      keys.reverse().forEach(key => {
          const item = paymentsCache[key];
          const amountNum = Number(item.amount) || 0;
          totalSum += amountNum;

          const formattedAmount = new Intl.NumberFormat('ar-IQ').format(amountNum);

          const tr = document.createElement('tr');
          tr.innerHTML = `
                    <td class="font-bold text-xs">${item.month || '-'}</td>
                    <td class="font-mono text-xs">${item.date || '-'}</td>
                    <td class="font-bold text-emerald-600 dark:text-emerald-400 text-sm">${formattedAmount} د.ع</td>
                    <td><span class="badge-status badge-complete"><i class="fa-solid fa-check"></i> تم التسديد</span></td>
                    <td class="no-print text-center">
                        <button onclick="window.confirmDeletePayment('${key}')" class="text-red-500 hover:text-red-700 dark:hover:text-red-400 px-2 py-1 rounded transition text-xs font-bold">
                            <i class="fa-regular fa-trash-can"></i> حذف
                        </button>
                    </td>
                `;
          tbody.appendChild(tr);
      });

      document.getElementById('total-paid-amount').textContent = `${new Intl.NumberFormat('ar-IQ').format(totalSum)} د.ع`;
      document.getElementById('total-payments-count').textContent = `سجلات المدفوعات المسجلة: ${keys.length}`;
  }

  window.confirmDeletePayment = function(key) {
      showConfirmModal(
          "حذف سجل الدفعة",
          "هل أنت متأكد من رغبتك في حذف هذه الدفعة المالية؟",
          () => {
              if (db) {
                  remove(ref(db, `payments/${key}`))
                      .then(() => showToast("تم حذف الدفعة بنجاح", "success"))
                      .catch(() => showToast("حدث خطأ أثناء الحذف", "error"));
              } else {
                  delete paymentsCache[key];
                  localStorage.setItem('univ_payments_cache', JSON.stringify(paymentsCache));
                  renderPaymentsTable();
                  showToast("تم الحذف محلياً", "success");
              }
          }
      );
  };

  // Search & Month Filters
  function setupFilters() {
      const searchInput = document.getElementById('table-search-input');
      const monthSelect = document.getElementById('month-filter-select');

      function applyTableFilter() {
          const query = searchInput.value.trim().toLowerCase();
          const selectedMonth = monthSelect.value;

          const rows = document.querySelectorAll('#attendance-table tbody tr');
          rows.forEach(tr => {
              const rowText = tr.textContent.toLowerCase();
              const rowMonth = tr.getAttribute('data-month');

              const matchesSearch = rowText.includes(query);
              const matchesMonth = (selectedMonth === 'ALL' || rowMonth === selectedMonth);

              if (matchesSearch && matchesMonth) {
                  tr.style.display = '';
              } else {
                  tr.style.display = 'none';
              }
          });
      }

      searchInput.oninput = applyTableFilter;
      monthSelect.onchange = applyTableFilter;
  }

  // Today Jump Button
  function setupTodayJump() {
      document.getElementById('today-btn').onclick = () => {
          const todayKey = formatDateForKey(new Date());
          const targetRow = document.getElementById(`day-${todayKey}`);

          if (targetRow) {
              targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
              targetRow.classList.add('today-highlight');
              setTimeout(() => targetRow.classList.remove('today-highlight'), 4000);
              showToast("تم الانتقال لصف اليوم الحالي", "info");
          } else {
              showToast("اليوم الحالي خارج نطاق أيام الدوام المتاحة", "warning");
          }
      };
  }

  // CSV Export Utility
  function exportToCSV() {
      let csvContent = "\uFEFFالتاريخ,اليوم,الذهاب,الرجوع,الحالة,الملاحظات\n";

      const rows = document.querySelectorAll('#attendance-table tbody tr');
      rows.forEach(tr => {
          if (tr.style.display === 'none') return;

          const date = tr.cells[0].textContent.trim();
          const day = tr.cells[1].textContent.trim();
          const checkIn = tr.querySelector('.check-in-input').checked ? "نعم" : "لا";
          const checkOut = tr.querySelector('.check-out-input').checked ? "نعم" : "لا";
          const status = tr.cells[4].textContent.trim();
          const existingNote = attendanceCache[dateKey] ? attendanceCache[dateKey].note : '';
          csvContent += `"${date}","${day}","${checkIn}","${checkOut}","${status}","${note}"\n`;
      });

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);
      link.setAttribute("href", url);
      link.setAttribute("download", `سجل_دوام_الجامعة_${formatDateForKey(new Date())}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast("تم تصدير ملف Excel بنجاح", "success");
  }

  // Initialization & Subscriptions
  window.addEventListener('DOMContentLoaded', () => {
      setupTheme();
      buildAttendanceTable();
      setupNoteModalListeners();
      setupFilters();
      setupTodayJump();

      // Setup Confirm Modal listeners
      document.getElementById('confirm-cancel-btn').onclick = closeConfirmModal;
      document.getElementById('confirm-ok-btn').onclick = () => {
          if (pendingConfirmAction) pendingConfirmAction();
          closeConfirmModal();
      };

      // Buttons Actions
      document.getElementById('add-payment-btn').onclick = addPaymentRecord;
      document.getElementById('export-csv-btn').onclick = exportToCSV;
      document.getElementById('print-report-btn').onclick = () => window.print();

      // Default Payment Date
      document.getElementById('payment-date').value = new Date().toISOString().slice(0, 10);

      // Real-time Firebase Sync or Offline Fallback
      if (db) {
          // Listen Attendance
          onValue(ref(db, 'attendance/'), (snapshot) => {
              const data = snapshot.val() || {};
              attendanceCache = data;

              for (const dateKey in data) {
                  updateSingleRowUI(dateKey, data[dateKey]);
              }
              recalculateMetrics();
          });

          // Listen Payments
          onValue(ref(db, 'payments/'), (snapshot) => {
              paymentsCache = snapshot.val() || {};
              renderPaymentsTable();
          });
      } else {
          // Offline Local Storage Fallback
          try {
              const localAtt = localStorage.getItem('univ_attendance_cache');
              if (localAtt) {
                  attendanceCache = JSON.parse(localAtt);
                  for (const dateKey in attendanceCache) {
                      updateSingleRowUI(dateKey, attendanceCache[dateKey]);
                  }
              }

              const localPay = localStorage.getItem('univ_payments_cache');
              if (localPay) {
                  paymentsCache = JSON.parse(localPay);
                  renderPaymentsTable();
              }
          } catch (e) {
              console.error("Local storage error:", e);
          }
          recalculateMetrics();
      }
  });