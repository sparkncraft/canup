/**
 * SDK-owned translations for the non-English Canva locales. English is omitted —
 * react-intl uses each message's `defaultMessage`.
 *
 * Every message is translated in every supported locale (a test pins full
 * coverage and ICU-placeholder parity against the English source). Each locale
 * has had a native-fluent review pass for grammar, register, and terminology;
 * the `ar` and `th` entries, and `canup.action.*`,
 * `canup.billing.openInBrowser`, `canup.subscription.onPlan`,
 * `canup.subscription.subscribedToPlan`,
 * `canup.subscription.pausedTitle`, `canup.subscription.unpaidTitle`,
 * `canup.subscription.graceEnds`, `canup.subscription.restore`,
 * `canup.subscription.subscribedAs`, `canup.subscription.trialWontConvert`,
 * `canup.subscription.endedAfterFailedPayment`, the singular arms of
 * `canup.credits.used`,
 * `canup.credits.buy`, `canup.app.*` and `canup.load.*` in every locale, still
 * warrant a final native spot-check before a public stable release.
 *
 * `canup.credits.used` carries an ICU `select` on the refresh interval:
 * the daily/weekly/monthly arms inflect the cadence as an adjective on "credits"
 * for that locale, and the `other` arm (lifetime / unset) drops the cadence word.
 * Where the credit noun agrees with the number, a `plural` picks the form, by
 * that language's CLDR plural rules: on `count` (the quota) where the noun
 * follows the quota, on `usedCount` (the credits used) where it follows them,
 * as in Italian and French ("3 crediti su 10").
 */
const translations: Record<string, Record<string, string>> = {
  ar: {
    'canup.credits.used':
      '{interval, select, daily {تم استخدام {used} من أصل {quota} من رصيد {appName} اليومي} weekly {تم استخدام {used} من أصل {quota} من رصيد {appName} الأسبوعي} monthly {تم استخدام {used} من أصل {quota} من رصيد {appName} الشهري} other {تم استخدام {used} من أصل {quota} من رصيد {appName}}}',
    'canup.credits.exhaustedTitle': 'لقد نفد رصيدك في {appName}.',
    'canup.credits.exhaustedRefresh': 'يتجدّد الرصيد في {resetDate}.',
    'canup.credits.buy': 'احصل على المزيد من رصيد {appName}',
    'canup.subscription.subscribed': 'أنت مشترك في {appName}.',
    'canup.subscription.subscribedToPlan': 'أنت مشترك في {planName}.',
    'canup.subscription.manage': 'إدارة الاشتراك في {appName}',
    'canup.subscription.cancelScheduled': 'ينتهي الاشتراك في {cancelDate}.',
    'canup.subscription.trial': 'أنت في الفترة التجريبية لـ {appName}.',
    'canup.subscription.trialEnds': 'تنتهي الفترة التجريبية في {trialEndDate}.',
    'canup.subscription.trialWontConvert': 'لن يبدأ اشتراكك بعد انتهاء الفترة التجريبية.',
    'canup.subscription.pastDueTitle': 'هناك مشكلة في عملية الدفع الخاصة بـ {appName}.',
    'canup.subscription.graceEnds': 'حدّث بطاقتك في موعد أقصاه {graceEndDate} للاحتفاظ باشتراكك.',
    'canup.subscription.freePlan': 'أنت تستخدم خطة {appName} المجانية.',
    'canup.subscription.onPlan': 'أنت تستخدم {planName}.',
    'canup.subscription.pausedTitle': 'اشتراكك في {appName} متوقف مؤقتًا.',
    'canup.subscription.unpaidTitle': 'اشتراكك في {appName} معلّق بسبب دفعة متأخرة.',
    'canup.subscription.restore': 'ادفع المبلغ المتأخر لاستعادة اشتراكك.',
    'canup.subscription.endedAfterFailedPayment':
      'انتهى اشتراكك في {appName} لأن إحدى الدفعات لم تتم.',
    'canup.subscription.subscribe': 'الاشتراك في {appName}',
    'canup.subscription.subscribedAs': 'الاشتراك باسم {email}.',
    'canup.billing.openFailed': 'تعذّر فتح صفحة الفوترة. يُرجى المحاولة مرة أخرى.',
    'canup.billing.openInBrowser': 'افتح هذا التطبيق في متصفح ويب لإدارة خطتك.',
    'canup.action.failed': 'تعذّر إتمام العملية. يُرجى المحاولة مرة أخرى.',
    'canup.action.offline': 'تعذّر الاتصال. يُرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.',
    'canup.action.unreachable': 'تعذّر الوصول إلى الخادم. يُرجى المحاولة مرة أخرى بعد قليل.',
    'canup.action.unavailable': 'هذه الميزة غير متاحة.',
    'canup.app.unavailable': 'هذا التطبيق لم يعد متاحًا.',
    'canup.app.temporarilyUnavailable': 'هذا التطبيق غير متاح مؤقتًا.',
    'canup.load.failed': 'تعذّر تحميل تفاصيل الفوترة.',
    'canup.load.creditsFailed': 'تعذّر تحميل رصيدك.',
    'canup.load.retry': 'إعادة المحاولة',
  },
  de: {
    'canup.credits.used':
      '{count, plural, one {{interval, select, daily {{used} von {quota} täglichen {appName}-Credit verbraucht} weekly {{used} von {quota} wöchentlichen {appName}-Credit verbraucht} monthly {{used} von {quota} monatlichen {appName}-Credit verbraucht} other {{used} von {quota} {appName}-Credit verbraucht}}} other {{interval, select, daily {{used} von {quota} täglichen {appName}-Credits verbraucht} weekly {{used} von {quota} wöchentlichen {appName}-Credits verbraucht} monthly {{used} von {quota} monatlichen {appName}-Credits verbraucht} other {{used} von {quota} {appName}-Credits verbraucht}}}}',
    'canup.credits.exhaustedTitle': 'Deine {appName}-Credits sind aufgebraucht.',
    'canup.credits.exhaustedRefresh': 'Credits werden am {resetDate} erneuert.',
    'canup.credits.buy': 'Mehr {appName}-Credits holen',
    'canup.subscription.subscribed': 'Du hast {appName} abonniert.',
    'canup.subscription.subscribedToPlan': 'Du hast {planName} abonniert.',
    'canup.subscription.manage': '{appName}-Abonnement verwalten',
    'canup.subscription.cancelScheduled': 'Abonnement endet am {cancelDate}.',
    'canup.subscription.trial': 'Du testest {appName}.',
    'canup.subscription.trialEnds': 'Testphase endet am {trialEndDate}.',
    'canup.subscription.trialWontConvert': 'Dein Abonnement beginnt nach der Testphase nicht.',
    'canup.subscription.pastDueTitle': 'Es gibt ein Problem mit deiner {appName}-Zahlung.',
    'canup.subscription.graceEnds':
      'Aktualisiere deine Karte bis zum {graceEndDate}, um dein Abonnement zu behalten.',
    'canup.subscription.freePlan': 'Du nutzt den kostenlosen {appName}-Tarif.',
    'canup.subscription.onPlan': 'Du nutzt {planName}.',
    'canup.subscription.pausedTitle': 'Dein {appName}-Abonnement ist pausiert.',
    'canup.subscription.unpaidTitle':
      'Dein {appName}-Abonnement ist ausgesetzt, weil eine Zahlung überfällig ist.',
    'canup.subscription.restore':
      'Bezahle den überfälligen Betrag, um dein Abonnement wieder zu aktivieren.',
    'canup.subscription.endedAfterFailedPayment':
      'Dein {appName}-Abonnement wurde beendet, weil eine Zahlung nicht geklappt hat.',
    'canup.subscription.subscribe': '{appName} abonnieren',
    'canup.subscription.subscribedAs': 'Abonniert als {email}.',
    'canup.billing.openFailed':
      'Die Abrechnung konnte nicht geöffnet werden. Bitte versuche es erneut.',
    'canup.billing.openInBrowser':
      'Öffne diese App in einem Webbrowser, um deinen Tarif zu verwalten.',
    'canup.action.failed':
      'Der Vorgang konnte nicht abgeschlossen werden. Bitte versuche es erneut.',
    'canup.action.offline':
      'Keine Verbindung möglich. Überprüfe deine Internetverbindung und versuche es erneut.',
    'canup.action.unreachable':
      'Der Server ist nicht erreichbar. Bitte versuche es gleich noch einmal.',
    'canup.action.unavailable': 'Diese Funktion ist nicht verfügbar.',
    'canup.app.unavailable': 'Diese App ist nicht mehr verfügbar.',
    'canup.app.temporarilyUnavailable': 'Diese App ist vorübergehend nicht verfügbar.',
    'canup.load.failed': 'Abrechnungsdetails konnten nicht geladen werden.',
    'canup.load.creditsFailed': 'Deine Credits konnten nicht geladen werden.',
    'canup.load.retry': 'Erneut versuchen',
  },
  es: {
    'canup.credits.used':
      '{count, plural, one {{interval, select, daily {Has usado {used} de {quota} crédito diario de {appName}} weekly {Has usado {used} de {quota} crédito semanal de {appName}} monthly {Has usado {used} de {quota} crédito mensual de {appName}} other {Has usado {used} de {quota} crédito de {appName}}}} many {{interval, select, daily {Has usado {used} de {quota} de créditos diarios de {appName}} weekly {Has usado {used} de {quota} de créditos semanales de {appName}} monthly {Has usado {used} de {quota} de créditos mensuales de {appName}} other {Has usado {used} de {quota} de créditos de {appName}}}} other {{interval, select, daily {Has usado {used} de {quota} créditos diarios de {appName}} weekly {Has usado {used} de {quota} créditos semanales de {appName}} monthly {Has usado {used} de {quota} créditos mensuales de {appName}} other {Has usado {used} de {quota} créditos de {appName}}}}}',
    'canup.credits.exhaustedTitle': 'Te has quedado sin créditos de {appName}.',
    'canup.credits.exhaustedRefresh': 'Los créditos se renuevan el {resetDate}.',
    'canup.credits.buy': 'Obtener más créditos de {appName}',
    'canup.subscription.subscribed': 'Tienes una suscripción a {appName}.',
    'canup.subscription.subscribedToPlan': 'Tienes una suscripción a {planName}.',
    'canup.subscription.manage': 'Gestionar la suscripción a {appName}',
    'canup.subscription.cancelScheduled': 'La suscripción finaliza el {cancelDate}.',
    'canup.subscription.trial': 'Estás probando {appName}.',
    'canup.subscription.trialEnds': 'La prueba finaliza el {trialEndDate}.',
    'canup.subscription.trialWontConvert': 'Tu suscripción no comenzará después de la prueba.',
    'canup.subscription.pastDueTitle': 'Hay un problema con tu pago de {appName}.',
    'canup.subscription.graceEnds':
      'Actualiza tu tarjeta a más tardar el {graceEndDate} para conservar tu suscripción.',
    'canup.subscription.freePlan': 'Estás en el plan gratuito de {appName}.',
    'canup.subscription.onPlan': 'Estás en {planName}.',
    'canup.subscription.pausedTitle': 'Tu suscripción a {appName} está en pausa.',
    'canup.subscription.unpaidTitle':
      'Tu suscripción a {appName} está suspendida porque hay un pago vencido.',
    'canup.subscription.restore': 'Paga el importe vencido para reactivar tu suscripción.',
    'canup.subscription.endedAfterFailedPayment':
      'Tu suscripción a {appName} terminó porque no se pudo completar un pago.',
    'canup.subscription.subscribe': 'Suscribirse a {appName}',
    'canup.subscription.subscribedAs': 'Suscripción a nombre de {email}.',
    'canup.billing.openFailed': 'No se pudo abrir la página de pago. Inténtalo de nuevo.',
    'canup.billing.openInBrowser': 'Abre esta app en un navegador web para gestionar tu plan.',
    'canup.action.failed': 'No se pudo completar la acción. Inténtalo de nuevo.',
    'canup.action.offline':
      'No se pudo conectar. Comprueba tu conexión a internet e inténtalo de nuevo.',
    'canup.action.unreachable':
      'No se pudo acceder al servidor. Inténtalo de nuevo en unos momentos.',
    'canup.action.unavailable': 'Esta función no está disponible.',
    'canup.app.unavailable': 'Esta app ya no está disponible.',
    'canup.app.temporarilyUnavailable': 'Esta app no está disponible temporalmente.',
    'canup.load.failed': 'No se pudieron cargar los datos de facturación.',
    'canup.load.creditsFailed': 'No se pudieron cargar tus créditos.',
    'canup.load.retry': 'Reintentar',
  },
  'es-419': {
    'canup.credits.used':
      '{count, plural, one {{interval, select, daily {Has usado {used} de {quota} crédito diario de {appName}} weekly {Has usado {used} de {quota} crédito semanal de {appName}} monthly {Has usado {used} de {quota} crédito mensual de {appName}} other {Has usado {used} de {quota} crédito de {appName}}}} many {{interval, select, daily {Has usado {used} de {quota} de créditos diarios de {appName}} weekly {Has usado {used} de {quota} de créditos semanales de {appName}} monthly {Has usado {used} de {quota} de créditos mensuales de {appName}} other {Has usado {used} de {quota} de créditos de {appName}}}} other {{interval, select, daily {Has usado {used} de {quota} créditos diarios de {appName}} weekly {Has usado {used} de {quota} créditos semanales de {appName}} monthly {Has usado {used} de {quota} créditos mensuales de {appName}} other {Has usado {used} de {quota} créditos de {appName}}}}}',
    'canup.credits.exhaustedTitle': 'Te quedaste sin créditos de {appName}.',
    'canup.credits.exhaustedRefresh': 'Los créditos se renuevan el {resetDate}.',
    'canup.credits.buy': 'Obtener más créditos de {appName}',
    'canup.subscription.subscribed': 'Tienes una suscripción a {appName}.',
    'canup.subscription.subscribedToPlan': 'Tienes una suscripción a {planName}.',
    'canup.subscription.manage': 'Administrar la suscripción a {appName}',
    'canup.subscription.cancelScheduled': 'La suscripción termina el {cancelDate}.',
    'canup.subscription.trial': 'Estás en una prueba de {appName}.',
    'canup.subscription.trialEnds': 'La prueba termina el {trialEndDate}.',
    'canup.subscription.trialWontConvert': 'Tu suscripción no comenzará después de la prueba.',
    'canup.subscription.pastDueTitle': 'Hay un problema con tu pago de {appName}.',
    'canup.subscription.graceEnds':
      'Actualiza tu tarjeta a más tardar el {graceEndDate} para conservar tu suscripción.',
    'canup.subscription.freePlan': 'Estás en el plan gratuito de {appName}.',
    'canup.subscription.onPlan': 'Estás en {planName}.',
    'canup.subscription.pausedTitle': 'Tu suscripción a {appName} está en pausa.',
    'canup.subscription.unpaidTitle':
      'Tu suscripción a {appName} está suspendida porque hay un pago vencido.',
    'canup.subscription.restore': 'Paga el monto vencido para reactivar tu suscripción.',
    'canup.subscription.endedAfterFailedPayment':
      'Tu suscripción a {appName} terminó porque no se pudo completar un pago.',
    'canup.subscription.subscribe': 'Suscribirse a {appName}',
    'canup.subscription.subscribedAs': 'Suscripción a nombre de {email}.',
    'canup.billing.openFailed': 'No se pudo abrir la página de pago. Vuelve a intentarlo.',
    'canup.billing.openInBrowser': 'Abre esta app en un navegador web para administrar tu plan.',
    'canup.action.failed': 'No se pudo completar la acción. Vuelve a intentarlo.',
    'canup.action.offline':
      'No se pudo conectar. Revisa tu conexión a internet y vuelve a intentarlo.',
    'canup.action.unreachable':
      'No se pudo acceder al servidor. Vuelve a intentarlo en unos momentos.',
    'canup.action.unavailable': 'Esta función no está disponible.',
    'canup.app.unavailable': 'Esta app ya no está disponible.',
    'canup.app.temporarilyUnavailable': 'Esta app no está disponible temporalmente.',
    'canup.load.failed': 'No se pudieron cargar los datos de facturación.',
    'canup.load.creditsFailed': 'No se pudieron cargar tus créditos.',
    'canup.load.retry': 'Reintentar',
  },
  fr: {
    'canup.credits.used':
      '{usedCount, plural, one {{interval, select, daily {Vous avez utilisé {used} crédit {appName} quotidien sur {quota}} weekly {Vous avez utilisé {used} crédit {appName} hebdomadaire sur {quota}} monthly {Vous avez utilisé {used} crédit {appName} mensuel sur {quota}} other {Vous avez utilisé {used} crédit {appName} sur {quota}}}} many {{interval, select, daily {Vous avez utilisé {used} de crédits {appName} quotidiens sur {quota}} weekly {Vous avez utilisé {used} de crédits {appName} hebdomadaires sur {quota}} monthly {Vous avez utilisé {used} de crédits {appName} mensuels sur {quota}} other {Vous avez utilisé {used} de crédits {appName} sur {quota}}}} other {{interval, select, daily {Vous avez utilisé {used} crédits {appName} quotidiens sur {quota}} weekly {Vous avez utilisé {used} crédits {appName} hebdomadaires sur {quota}} monthly {Vous avez utilisé {used} crédits {appName} mensuels sur {quota}} other {Vous avez utilisé {used} crédits {appName} sur {quota}}}}}',
    'canup.credits.exhaustedTitle': "Vous n'avez plus de crédits {appName}.",
    'canup.credits.exhaustedRefresh': 'Les crédits se renouvellent le {resetDate}.',
    'canup.credits.buy': 'Obtenir plus de crédits {appName}',
    'canup.subscription.subscribed': 'Vous êtes abonné(e) à {appName}.',
    'canup.subscription.subscribedToPlan': 'Vous êtes abonné(e) à {planName}.',
    'canup.subscription.manage': "Gérer l'abonnement {appName}",
    'canup.subscription.cancelScheduled': "L'abonnement prend fin le {cancelDate}.",
    'canup.subscription.trial': "Vous bénéficiez d'un essai de {appName}.",
    'canup.subscription.trialEnds': "L'essai prend fin le {trialEndDate}.",
    'canup.subscription.trialWontConvert': "Votre abonnement ne commencera pas après l'essai.",
    'canup.subscription.pastDueTitle': 'Un problème est survenu avec votre paiement {appName}.',
    'canup.subscription.graceEnds':
      'Mettez à jour votre carte au plus tard le {graceEndDate} pour conserver votre abonnement.',
    'canup.subscription.freePlan': 'Vous utilisez le forfait gratuit de {appName}.',
    'canup.subscription.onPlan': 'Vous utilisez {planName}.',
    'canup.subscription.pausedTitle': 'Votre abonnement {appName} est en pause.',
    'canup.subscription.unpaidTitle':
      "Votre abonnement {appName} est suspendu en raison d'un paiement en retard.",
    'canup.subscription.restore': 'Réglez le montant en retard pour réactiver votre abonnement.',
    'canup.subscription.endedAfterFailedPayment':
      "Votre abonnement {appName} a pris fin, car un paiement n'a pas abouti.",
    'canup.subscription.subscribe': "S'abonner à {appName}",
    'canup.subscription.subscribedAs': 'Abonnement au nom de {email}.',
    'canup.billing.openFailed': "Impossible d'ouvrir la page de paiement. Veuillez réessayer.",
    'canup.billing.openInBrowser':
      'Ouvrez cette application dans un navigateur web pour gérer votre forfait.',
    'canup.action.failed': "Impossible de terminer l'opération. Veuillez réessayer.",
    'canup.action.offline':
      'Impossible de se connecter. Vérifiez votre connexion Internet et réessayez.',
    'canup.action.unreachable':
      'Impossible de joindre le serveur. Réessayez dans quelques instants.',
    'canup.action.unavailable': "Cette fonctionnalité n'est pas disponible.",
    'canup.app.unavailable': "Cette application n'est plus disponible.",
    'canup.app.temporarilyUnavailable': 'Cette application est temporairement indisponible.',
    'canup.load.failed': 'Impossible de charger les informations de facturation.',
    'canup.load.creditsFailed': 'Impossible de charger vos crédits.',
    'canup.load.retry': 'Réessayer',
  },
  id: {
    'canup.credits.used':
      '{interval, select, daily {Terpakai {used} dari {quota} kredit {appName} harian} weekly {Terpakai {used} dari {quota} kredit {appName} mingguan} monthly {Terpakai {used} dari {quota} kredit {appName} bulanan} other {Terpakai {used} dari {quota} kredit {appName}}}',
    'canup.credits.exhaustedTitle': 'Kredit {appName} Anda telah habis.',
    'canup.credits.exhaustedRefresh': 'Kredit akan diperbarui pada {resetDate}.',
    'canup.credits.buy': 'Dapatkan lebih banyak kredit {appName}',
    'canup.subscription.subscribed': 'Anda berlangganan {appName}.',
    'canup.subscription.subscribedToPlan': 'Anda berlangganan {planName}.',
    'canup.subscription.manage': 'Kelola langganan {appName}',
    'canup.subscription.cancelScheduled': 'Langganan berakhir pada {cancelDate}.',
    'canup.subscription.trial': 'Anda sedang menjalani uji coba {appName}.',
    'canup.subscription.trialEnds': 'Uji coba berakhir pada {trialEndDate}.',
    'canup.subscription.trialWontConvert': 'Langganan Anda tidak akan dimulai setelah uji coba.',
    'canup.subscription.pastDueTitle': 'Ada masalah dengan pembayaran {appName} Anda.',
    'canup.subscription.graceEnds':
      'Perbarui kartu Anda paling lambat {graceEndDate} agar langganan Anda tetap aktif.',
    'canup.subscription.freePlan': 'Anda menggunakan paket gratis {appName}.',
    'canup.subscription.onPlan': 'Anda menggunakan {planName}.',
    'canup.subscription.pausedTitle': 'Langganan {appName} Anda dijeda.',
    'canup.subscription.unpaidTitle':
      'Langganan {appName} Anda ditangguhkan karena ada pembayaran yang terlambat.',
    'canup.subscription.restore':
      'Bayar tagihan yang terlambat untuk mengaktifkan kembali langganan Anda.',
    'canup.subscription.endedAfterFailedPayment':
      'Langganan {appName} Anda berakhir karena pembayaran tidak berhasil.',
    'canup.subscription.subscribe': 'Berlangganan {appName}',
    'canup.subscription.subscribedAs': 'Berlangganan sebagai {email}.',
    'canup.billing.openFailed': 'Tidak dapat membuka halaman pembayaran. Coba lagi.',
    'canup.billing.openInBrowser': 'Buka aplikasi ini di browser web untuk mengelola paket Anda.',
    'canup.action.failed': 'Tidak dapat menyelesaikan tindakan ini. Coba lagi.',
    'canup.action.offline': 'Tidak dapat terhubung. Periksa koneksi internet Anda, lalu coba lagi.',
    'canup.action.unreachable': 'Tidak dapat menjangkau server. Coba lagi sebentar lagi.',
    'canup.action.unavailable': 'Fitur ini tidak tersedia.',
    'canup.app.unavailable': 'Aplikasi ini sudah tidak tersedia.',
    'canup.app.temporarilyUnavailable': 'Aplikasi ini untuk sementara tidak tersedia.',
    'canup.load.failed': 'Tidak dapat memuat detail penagihan.',
    'canup.load.creditsFailed': 'Tidak dapat memuat kredit Anda.',
    'canup.load.retry': 'Coba lagi',
  },
  it: {
    'canup.credits.used':
      '{usedCount, plural, one {{interval, select, daily {Hai usato {used} credito giornaliero {appName} su {quota}} weekly {Hai usato {used} credito settimanale {appName} su {quota}} monthly {Hai usato {used} credito mensile {appName} su {quota}} other {Hai usato {used} credito {appName} su {quota}}}} many {{interval, select, daily {Hai usato {used} di crediti giornalieri {appName} su {quota}} weekly {Hai usato {used} di crediti settimanali {appName} su {quota}} monthly {Hai usato {used} di crediti mensili {appName} su {quota}} other {Hai usato {used} di crediti {appName} su {quota}}}} other {{interval, select, daily {Hai usato {used} crediti giornalieri {appName} su {quota}} weekly {Hai usato {used} crediti settimanali {appName} su {quota}} monthly {Hai usato {used} crediti mensili {appName} su {quota}} other {Hai usato {used} crediti {appName} su {quota}}}}}',
    'canup.credits.exhaustedTitle': 'Hai esaurito i crediti {appName}.',
    'canup.credits.exhaustedRefresh': 'I crediti si rinnovano il giorno {resetDate}.',
    'canup.credits.buy': 'Ottieni altri crediti {appName}',
    'canup.subscription.subscribed': 'Hai un abbonamento a {appName}.',
    'canup.subscription.subscribedToPlan': 'Hai un abbonamento a {planName}.',
    'canup.subscription.manage': "Gestisci l'abbonamento a {appName}",
    'canup.subscription.cancelScheduled': "L'abbonamento termina il giorno {cancelDate}.",
    'canup.subscription.trial': 'Hai una prova gratuita di {appName}.',
    'canup.subscription.trialEnds': 'La prova termina il giorno {trialEndDate}.',
    'canup.subscription.trialWontConvert': 'Il tuo abbonamento non inizierà dopo la prova.',
    'canup.subscription.pastDueTitle': "C'è un problema con il pagamento di {appName}.",
    'canup.subscription.graceEnds':
      'Aggiorna la tua carta entro il giorno {graceEndDate} per mantenere il tuo abbonamento.',
    'canup.subscription.freePlan': 'Usi il piano gratuito di {appName}.',
    'canup.subscription.onPlan': 'Usi {planName}.',
    'canup.subscription.pausedTitle': 'Il tuo abbonamento a {appName} è in pausa.',
    'canup.subscription.unpaidTitle':
      'Il tuo abbonamento a {appName} è sospeso perché un pagamento è scaduto.',
    'canup.subscription.restore': "Paga l'importo scaduto per riattivare il tuo abbonamento.",
    'canup.subscription.endedAfterFailedPayment':
      'Il tuo abbonamento a {appName} è terminato perché un pagamento non è andato a buon fine.',
    'canup.subscription.subscribe': 'Abbonati a {appName}',
    'canup.subscription.subscribedAs': 'Abbonamento intestato a {email}.',
    'canup.billing.openFailed': 'Impossibile aprire la pagina di pagamento. Riprova.',
    'canup.billing.openInBrowser': 'Apri questa app in un browser web per gestire il tuo piano.',
    'canup.action.failed': "Impossibile completare l'operazione. Riprova.",
    'canup.action.offline':
      'Impossibile connettersi. Controlla la connessione a Internet e riprova.',
    'canup.action.unreachable': 'Impossibile raggiungere il server. Riprova tra qualche istante.',
    'canup.action.unavailable': 'Questa funzione non è disponibile.',
    'canup.app.unavailable': 'Questa app non è più disponibile.',
    'canup.app.temporarilyUnavailable': 'Questa app non è al momento disponibile.',
    'canup.load.failed': 'Impossibile caricare i dettagli di fatturazione.',
    'canup.load.creditsFailed': 'Impossibile caricare i tuoi crediti.',
    'canup.load.retry': 'Riprova',
  },
  ja: {
    'canup.credits.used':
      '{interval, select, daily {{appName} の日次クレジット {used}/{quota} 使用済み} weekly {{appName} の週次クレジット {used}/{quota} 使用済み} monthly {{appName} の月次クレジット {used}/{quota} 使用済み} other {{appName} クレジット {used}/{quota} 使用済み}}',
    'canup.credits.exhaustedTitle': '{appName} のクレジットを使い切りました。',
    'canup.credits.exhaustedRefresh': 'クレジットは{resetDate}に更新されます。',
    'canup.credits.buy': '{appName} クレジットを追加',
    'canup.subscription.subscribed': '{appName} のサブスクリプションに登録済みです。',
    'canup.subscription.subscribedToPlan': '{planName} のサブスクリプションに登録済みです。',
    'canup.subscription.manage': '{appName} のサブスクリプションを管理',
    'canup.subscription.cancelScheduled': 'サブスクリプションは{cancelDate}に終了します。',
    'canup.subscription.trial': '{appName} の無料トライアル中です。',
    'canup.subscription.trialEnds': 'トライアルは{trialEndDate}に終了します。',
    'canup.subscription.trialWontConvert': 'トライアル終了後にサブスクリプションは開始されません。',
    'canup.subscription.pastDueTitle': '{appName} のお支払いに問題があります。',
    'canup.subscription.graceEnds':
      'サブスクリプションを継続するには、{graceEndDate}までにカード情報を更新してください。',
    'canup.subscription.freePlan': '{appName} の無料プランをご利用中です。',
    'canup.subscription.onPlan': '{planName} をご利用中です。',
    'canup.subscription.pausedTitle': '{appName} のサブスクリプションは一時停止中です。',
    'canup.subscription.unpaidTitle':
      'お支払いの期限が過ぎているため、{appName} のサブスクリプションは保留中です。',
    'canup.subscription.restore':
      'サブスクリプションを再開するには、期限が過ぎたお支払いを完了してください。',
    'canup.subscription.endedAfterFailedPayment':
      'お支払いが完了しなかったため、{appName} のサブスクリプションは終了しました。',
    'canup.subscription.subscribe': '{appName} のサブスクリプションに登録',
    'canup.subscription.subscribedAs': '{email} で登録済み',
    'canup.billing.openFailed': '請求ページを開けませんでした。もう一度お試しください。',
    'canup.billing.openInBrowser':
      'プランを管理するには、ウェブブラウザでこのアプリを開いてください。',
    'canup.action.failed': '処理を完了できませんでした。もう一度お試しください。',
    'canup.action.offline':
      '接続できませんでした。インターネット接続を確認して、もう一度お試しください。',
    'canup.action.unreachable':
      'サーバーに接続できませんでした。しばらくしてからもう一度お試しください。',
    'canup.action.unavailable': 'この機能はご利用いただけません。',
    'canup.app.unavailable': 'このアプリはご利用いただけなくなりました。',
    'canup.app.temporarilyUnavailable': 'このアプリは一時的にご利用いただけません。',
    'canup.load.failed': '請求情報を読み込めませんでした。',
    'canup.load.creditsFailed': 'クレジットを読み込めませんでした。',
    'canup.load.retry': '再試行',
  },
  ko: {
    'canup.credits.used':
      '{interval, select, daily {{appName} 일간 크레딧 {quota}개 중 {used}개 사용} weekly {{appName} 주간 크레딧 {quota}개 중 {used}개 사용} monthly {{appName} 월간 크레딧 {quota}개 중 {used}개 사용} other {{appName} 크레딧 {quota}개 중 {used}개 사용}}',
    'canup.credits.exhaustedTitle': '{appName} 크레딧을 모두 사용했습니다.',
    'canup.credits.exhaustedRefresh': '크레딧은 {resetDate}에 갱신됩니다.',
    'canup.credits.buy': '{appName} 크레딧 더 받기',
    'canup.subscription.subscribed': '{appName}을(를) 구독 중입니다.',
    'canup.subscription.subscribedToPlan': '{planName}을(를) 구독 중입니다.',
    'canup.subscription.manage': '{appName} 구독 관리',
    'canup.subscription.cancelScheduled': '구독이 {cancelDate}에 종료됩니다.',
    'canup.subscription.trial': '{appName} 무료 체험을 이용 중입니다.',
    'canup.subscription.trialEnds': '무료 체험이 {trialEndDate}에 종료됩니다.',
    'canup.subscription.trialWontConvert': '무료 체험이 끝난 후 구독이 시작되지 않습니다.',
    'canup.subscription.pastDueTitle': '{appName} 결제에 문제가 있습니다.',
    'canup.subscription.graceEnds':
      '구독을 유지하려면 {graceEndDate}까지 카드 정보를 업데이트하세요.',
    'canup.subscription.freePlan': '{appName} 무료 요금제를 이용 중입니다.',
    'canup.subscription.onPlan': '{planName}을(를) 이용 중입니다.',
    'canup.subscription.pausedTitle': '{appName} 구독이 일시 중지되었습니다.',
    'canup.subscription.unpaidTitle': '결제가 연체되어 {appName} 구독이 보류되었습니다.',
    'canup.subscription.restore': '구독을 다시 이용하려면 연체된 금액을 결제하세요.',
    'canup.subscription.endedAfterFailedPayment':
      '결제가 완료되지 않아 {appName} 구독이 종료되었습니다.',
    'canup.subscription.subscribe': '{appName} 구독',
    'canup.subscription.subscribedAs': '{email} 계정으로 구독 중',
    'canup.billing.openFailed': '결제 페이지를 열 수 없습니다. 다시 시도해 주세요.',
    'canup.billing.openInBrowser': '요금제를 관리하려면 웹 브라우저에서 이 앱을 여세요.',
    'canup.action.failed': '작업을 완료할 수 없습니다. 다시 시도해 주세요.',
    'canup.action.offline': '연결할 수 없습니다. 인터넷 연결을 확인한 후 다시 시도해 주세요.',
    'canup.action.unreachable': '서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',
    'canup.action.unavailable': '이 기능은 사용할 수 없습니다.',
    'canup.app.unavailable': '이 앱은 더 이상 사용할 수 없습니다.',
    'canup.app.temporarilyUnavailable': '이 앱은 일시적으로 사용할 수 없습니다.',
    'canup.load.failed': '결제 정보를 불러올 수 없습니다.',
    'canup.load.creditsFailed': '크레딧을 불러올 수 없습니다.',
    'canup.load.retry': '다시 시도',
  },
  ms: {
    'canup.credits.used':
      '{interval, select, daily {Digunakan {used} daripada {quota} kredit {appName} harian} weekly {Digunakan {used} daripada {quota} kredit {appName} mingguan} monthly {Digunakan {used} daripada {quota} kredit {appName} bulanan} other {Digunakan {used} daripada {quota} kredit {appName}}}',
    'canup.credits.exhaustedTitle': 'Kredit {appName} anda telah habis.',
    'canup.credits.exhaustedRefresh': 'Kredit akan diperbaharui pada {resetDate}.',
    'canup.credits.buy': 'Dapatkan lebih banyak kredit {appName}',
    'canup.subscription.subscribed': 'Anda telah melanggan {appName}.',
    'canup.subscription.subscribedToPlan': 'Anda telah melanggan {planName}.',
    'canup.subscription.manage': 'Urus langganan {appName}',
    'canup.subscription.cancelScheduled': 'Langganan tamat pada {cancelDate}.',
    'canup.subscription.trial': 'Anda sedang dalam tempoh percubaan {appName}.',
    'canup.subscription.trialEnds': 'Percubaan tamat pada {trialEndDate}.',
    'canup.subscription.trialWontConvert': 'Langganan anda tidak akan bermula selepas percubaan.',
    'canup.subscription.pastDueTitle': 'Terdapat masalah dengan pembayaran {appName} anda.',
    'canup.subscription.graceEnds':
      'Kemas kini kad anda paling lambat {graceEndDate} untuk mengekalkan langganan anda.',
    'canup.subscription.freePlan': 'Anda menggunakan pelan percuma {appName}.',
    'canup.subscription.onPlan': 'Anda menggunakan {planName}.',
    'canup.subscription.pausedTitle': 'Langganan {appName} anda dijeda.',
    'canup.subscription.unpaidTitle':
      'Langganan {appName} anda digantung kerana terdapat bayaran yang tertunggak.',
    'canup.subscription.restore':
      'Bayar jumlah tertunggak untuk mengaktifkan semula langganan anda.',
    'canup.subscription.endedAfterFailedPayment':
      'Langganan {appName} anda telah tamat kerana pembayaran tidak berjaya.',
    'canup.subscription.subscribe': 'Langgan {appName}',
    'canup.subscription.subscribedAs': 'Melanggan sebagai {email}.',
    'canup.billing.openFailed': 'Tidak dapat membuka halaman pembayaran. Cuba lagi.',
    'canup.billing.openInBrowser': 'Buka aplikasi ini dalam pelayar web untuk mengurus pelan anda.',
    'canup.action.failed': 'Tidak dapat menyelesaikan tindakan ini. Cuba lagi.',
    'canup.action.offline': 'Tidak dapat menyambung. Semak sambungan internet anda dan cuba lagi.',
    'canup.action.unreachable': 'Tidak dapat mencapai pelayan. Cuba lagi sebentar lagi.',
    'canup.action.unavailable': 'Ciri ini tidak tersedia.',
    'canup.app.unavailable': 'Aplikasi ini tidak lagi tersedia.',
    'canup.app.temporarilyUnavailable': 'Aplikasi ini tidak tersedia buat sementara waktu.',
    'canup.load.failed': 'Tidak dapat memuatkan butiran pengebilan.',
    'canup.load.creditsFailed': 'Tidak dapat memuatkan kredit anda.',
    'canup.load.retry': 'Cuba lagi',
  },
  nl: {
    'canup.credits.used':
      '{count, plural, one {{interval, select, daily {{used} van {quota} dagelijkse {appName}-credit gebruikt} weekly {{used} van {quota} wekelijkse {appName}-credit gebruikt} monthly {{used} van {quota} maandelijkse {appName}-credit gebruikt} other {{used} van {quota} {appName}-credit gebruikt}}} other {{interval, select, daily {{used} van {quota} dagelijkse {appName}-credits gebruikt} weekly {{used} van {quota} wekelijkse {appName}-credits gebruikt} monthly {{used} van {quota} maandelijkse {appName}-credits gebruikt} other {{used} van {quota} {appName}-credits gebruikt}}}}',
    'canup.credits.exhaustedTitle': 'Je {appName}-credits zijn op.',
    'canup.credits.exhaustedRefresh': 'Credits worden vernieuwd op {resetDate}.',
    'canup.credits.buy': 'Meer {appName}-credits krijgen',
    'canup.subscription.subscribed': 'Je bent geabonneerd op {appName}.',
    'canup.subscription.subscribedToPlan': 'Je bent geabonneerd op {planName}.',
    'canup.subscription.manage': '{appName}-abonnement beheren',
    'canup.subscription.cancelScheduled': 'Abonnement eindigt op {cancelDate}.',
    'canup.subscription.trial': 'Je gebruikt een proefperiode van {appName}.',
    'canup.subscription.trialEnds': 'Proefperiode eindigt op {trialEndDate}.',
    'canup.subscription.trialWontConvert': 'Je abonnement start niet na de proefperiode.',
    'canup.subscription.pastDueTitle': 'Er is een probleem met je betaling voor {appName}.',
    'canup.subscription.graceEnds':
      'Werk je kaart uiterlijk op {graceEndDate} bij om je abonnement te behouden.',
    'canup.subscription.freePlan': 'Je gebruikt het gratis {appName}-plan.',
    'canup.subscription.onPlan': 'Je gebruikt {planName}.',
    'canup.subscription.pausedTitle': 'Je abonnement op {appName} is gepauzeerd.',
    'canup.subscription.unpaidTitle':
      'Je abonnement op {appName} is opgeschort omdat een betaling achterstallig is.',
    'canup.subscription.restore':
      'Betaal het achterstallige bedrag om je abonnement weer te activeren.',
    'canup.subscription.endedAfterFailedPayment':
      'Je abonnement op {appName} is beëindigd omdat een betaling niet is gelukt.',
    'canup.subscription.subscribe': 'Abonneren op {appName}',
    'canup.subscription.subscribedAs': 'Geabonneerd als {email}.',
    'canup.billing.openFailed': 'Kan de betaalpagina niet openen. Probeer het opnieuw.',
    'canup.billing.openInBrowser': 'Open deze app in een webbrowser om je plan te beheren.',
    'canup.action.failed': 'Dat is niet gelukt. Probeer het opnieuw.',
    'canup.action.offline':
      'Kan geen verbinding maken. Controleer je internetverbinding en probeer het opnieuw.',
    'canup.action.unreachable': 'De server is niet bereikbaar. Probeer het zo meteen opnieuw.',
    'canup.action.unavailable': 'Deze functie is niet beschikbaar.',
    'canup.app.unavailable': 'Deze app is niet meer beschikbaar.',
    'canup.app.temporarilyUnavailable': 'Deze app is tijdelijk niet beschikbaar.',
    'canup.load.failed': 'Factuurgegevens konden niet worden geladen.',
    'canup.load.creditsFailed': 'Je credits konden niet worden geladen.',
    'canup.load.retry': 'Opnieuw proberen',
  },
  pl: {
    'canup.credits.used':
      '{count, plural, one {{interval, select, daily {Wykorzystano {used} z {quota} dziennego kredytu {appName}} weekly {Wykorzystano {used} z {quota} tygodniowego kredytu {appName}} monthly {Wykorzystano {used} z {quota} miesięcznego kredytu {appName}} other {Wykorzystano {used} z {quota} kredytu {appName}}}} other {{interval, select, daily {Wykorzystano {used} z {quota} dziennych kredytów {appName}} weekly {Wykorzystano {used} z {quota} tygodniowych kredytów {appName}} monthly {Wykorzystano {used} z {quota} miesięcznych kredytów {appName}} other {Wykorzystano {used} z {quota} kredytów {appName}}}}}',
    'canup.credits.exhaustedTitle': 'Nie masz już kredytów {appName}.',
    'canup.credits.exhaustedRefresh': 'Kredyty odnowią się {resetDate}.',
    'canup.credits.buy': 'Zdobądź więcej kredytów {appName}',
    'canup.subscription.subscribed': 'Masz subskrypcję {appName}.',
    'canup.subscription.subscribedToPlan': 'Masz subskrypcję {planName}.',
    'canup.subscription.manage': 'Zarządzaj subskrypcją {appName}',
    'canup.subscription.cancelScheduled': 'Subskrypcja kończy się {cancelDate}.',
    'canup.subscription.trial': 'Korzystasz z wersji próbnej {appName}.',
    'canup.subscription.trialEnds': 'Wersja próbna kończy się {trialEndDate}.',
    'canup.subscription.trialWontConvert': 'Subskrypcja nie rozpocznie się po wersji próbnej.',
    'canup.subscription.pastDueTitle': 'Wystąpił problem z płatnością za {appName}.',
    'canup.subscription.graceEnds':
      'Zaktualizuj kartę do {graceEndDate}, aby zachować subskrypcję.',
    'canup.subscription.freePlan': 'Korzystasz z darmowego planu {appName}.',
    'canup.subscription.onPlan': 'Korzystasz z {planName}.',
    'canup.subscription.pausedTitle': 'Twoja subskrypcja {appName} jest wstrzymana.',
    'canup.subscription.unpaidTitle':
      'Twoja subskrypcja {appName} jest zawieszona z powodu zaległej płatności.',
    'canup.subscription.restore': 'Opłać zaległą kwotę, aby przywrócić subskrypcję.',
    'canup.subscription.endedAfterFailedPayment':
      'Twoja subskrypcja {appName} została zakończona, ponieważ płatność się nie powiodła.',
    'canup.subscription.subscribe': 'Subskrybuj {appName}',
    'canup.subscription.subscribedAs': 'Subskrypcja przypisana do {email}.',
    'canup.billing.openFailed': 'Nie można otworzyć strony płatności. Spróbuj ponownie.',
    'canup.billing.openInBrowser':
      'Otwórz tę aplikację w przeglądarce internetowej, aby zarządzać swoim planem.',
    'canup.action.failed': 'Nie udało się wykonać tej czynności. Spróbuj ponownie.',
    'canup.action.offline':
      'Nie można nawiązać połączenia. Sprawdź połączenie z internetem i spróbuj ponownie.',
    'canup.action.unreachable': 'Nie można połączyć się z serwerem. Spróbuj ponownie za chwilę.',
    'canup.action.unavailable': 'Ta funkcja jest niedostępna.',
    'canup.app.unavailable': 'Ta aplikacja nie jest już dostępna.',
    'canup.app.temporarilyUnavailable': 'Ta aplikacja jest tymczasowo niedostępna.',
    'canup.load.failed': 'Nie udało się wczytać danych rozliczeniowych.',
    'canup.load.creditsFailed': 'Nie udało się wczytać Twoich kredytów.',
    'canup.load.retry': 'Spróbuj ponownie',
  },
  'pt-BR': {
    'canup.credits.used':
      '{count, plural, one {{interval, select, daily {Você usou {used} de {quota} crédito diário do {appName}} weekly {Você usou {used} de {quota} crédito semanal do {appName}} monthly {Você usou {used} de {quota} crédito mensal do {appName}} other {Você usou {used} de {quota} crédito do {appName}}}} many {{interval, select, daily {Você usou {used} de {quota} de créditos diários do {appName}} weekly {Você usou {used} de {quota} de créditos semanais do {appName}} monthly {Você usou {used} de {quota} de créditos mensais do {appName}} other {Você usou {used} de {quota} de créditos do {appName}}}} other {{interval, select, daily {Você usou {used} de {quota} créditos diários do {appName}} weekly {Você usou {used} de {quota} créditos semanais do {appName}} monthly {Você usou {used} de {quota} créditos mensais do {appName}} other {Você usou {used} de {quota} créditos do {appName}}}}}',
    'canup.credits.exhaustedTitle': 'Seus créditos do {appName} acabaram.',
    'canup.credits.exhaustedRefresh': 'Os créditos são renovados em {resetDate}.',
    'canup.credits.buy': 'Obter mais créditos do {appName}',
    'canup.subscription.subscribed': 'Você é assinante do {appName}.',
    'canup.subscription.subscribedToPlan': 'Você é assinante do {planName}.',
    'canup.subscription.manage': 'Gerenciar assinatura do {appName}',
    'canup.subscription.cancelScheduled': 'A assinatura termina em {cancelDate}.',
    'canup.subscription.trial': 'Você está em um período de avaliação do {appName}.',
    'canup.subscription.trialEnds': 'O período de avaliação termina em {trialEndDate}.',
    'canup.subscription.trialWontConvert':
      'Sua assinatura não vai começar depois do período de avaliação.',
    'canup.subscription.pastDueTitle': 'Há um problema com seu pagamento do {appName}.',
    'canup.subscription.graceEnds':
      'Atualize seu cartão até {graceEndDate} para manter sua assinatura.',
    'canup.subscription.freePlan': 'Você está no plano gratuito do {appName}.',
    'canup.subscription.onPlan': 'Você está no {planName}.',
    'canup.subscription.pausedTitle': 'Sua assinatura do {appName} está pausada.',
    'canup.subscription.unpaidTitle':
      'Sua assinatura do {appName} está suspensa porque há um pagamento em atraso.',
    'canup.subscription.restore': 'Pague o valor em atraso para reativar sua assinatura.',
    'canup.subscription.endedAfterFailedPayment':
      'Sua assinatura do {appName} terminou porque um pagamento não foi concluído.',
    'canup.subscription.subscribe': 'Assinar o {appName}',
    'canup.subscription.subscribedAs': 'Assinatura em nome de {email}.',
    'canup.billing.openFailed': 'Não foi possível abrir a página de pagamento. Tente novamente.',
    'canup.billing.openInBrowser': 'Abra este app em um navegador da web para gerenciar seu plano.',
    'canup.action.failed': 'Não foi possível concluir a ação. Tente novamente.',
    'canup.action.offline':
      'Não foi possível conectar. Verifique sua conexão com a internet e tente novamente.',
    'canup.action.unreachable':
      'Não foi possível acessar o servidor. Tente novamente em instantes.',
    'canup.action.unavailable': 'Este recurso não está disponível.',
    'canup.app.unavailable': 'Este app não está mais disponível.',
    'canup.app.temporarilyUnavailable': 'Este app está temporariamente indisponível.',
    'canup.load.failed': 'Não foi possível carregar os dados de cobrança.',
    'canup.load.creditsFailed': 'Não foi possível carregar seus créditos.',
    'canup.load.retry': 'Tentar novamente',
  },
  ro: {
    'canup.credits.used':
      '{count, plural, one {{interval, select, daily {Ai folosit {used} din {quota} credit {appName} zilnic} weekly {Ai folosit {used} din {quota} credit {appName} săptămânal} monthly {Ai folosit {used} din {quota} credit {appName} lunar} other {Ai folosit {used} din {quota} credit {appName}}}} few {{interval, select, daily {Ai folosit {used} din {quota} credite {appName} zilnice} weekly {Ai folosit {used} din {quota} credite {appName} săptămânale} monthly {Ai folosit {used} din {quota} credite {appName} lunare} other {Ai folosit {used} din {quota} credite {appName}}}} other {{interval, select, daily {Ai folosit {used} din {quota} de credite {appName} zilnice} weekly {Ai folosit {used} din {quota} de credite {appName} săptămânale} monthly {Ai folosit {used} din {quota} de credite {appName} lunare} other {Ai folosit {used} din {quota} de credite {appName}}}}}',
    'canup.credits.exhaustedTitle': 'Nu mai ai credite {appName}.',
    'canup.credits.exhaustedRefresh': 'Creditele se reînnoiesc pe {resetDate}.',
    'canup.credits.buy': 'Obține mai multe credite {appName}',
    'canup.subscription.subscribed': 'Ești abonat(ă) la {appName}.',
    'canup.subscription.subscribedToPlan': 'Ești abonat(ă) la {planName}.',
    'canup.subscription.manage': 'Gestionează abonamentul la {appName}',
    'canup.subscription.cancelScheduled': 'Abonamentul se încheie pe {cancelDate}.',
    'canup.subscription.trial': 'Ești în perioada de probă pentru {appName}.',
    'canup.subscription.trialEnds': 'Perioada de probă se încheie pe {trialEndDate}.',
    'canup.subscription.trialWontConvert': 'Abonamentul tău nu va începe după perioada de probă.',
    'canup.subscription.pastDueTitle': 'Există o problemă cu plata ta pentru {appName}.',
    'canup.subscription.graceEnds':
      'Actualizează-ți cardul până pe {graceEndDate} ca să-ți păstrezi abonamentul.',
    'canup.subscription.freePlan': 'Folosești planul gratuit {appName}.',
    'canup.subscription.onPlan': 'Folosești {planName}.',
    'canup.subscription.pausedTitle': 'Abonamentul tău {appName} este întrerupt temporar.',
    'canup.subscription.unpaidTitle':
      'Abonamentul tău {appName} este suspendat din cauza unei plăți restante.',
    'canup.subscription.restore': 'Plătește suma restantă ca să-ți reactivezi abonamentul.',
    'canup.subscription.endedAfterFailedPayment':
      'Abonamentul tău {appName} s-a încheiat pentru că o plată nu a reușit.',
    'canup.subscription.subscribe': 'Abonează-te la {appName}',
    'canup.subscription.subscribedAs': 'Abonament asociat cu {email}.',
    'canup.billing.openFailed': 'Pagina de plată nu a putut fi deschisă. Încearcă din nou.',
    'canup.billing.openInBrowser':
      'Deschide această aplicație într-un browser web pentru a-ți gestiona planul.',
    'canup.action.failed': 'Acțiunea nu a putut fi finalizată. Încearcă din nou.',
    'canup.action.offline':
      'Nu s-a putut realiza conexiunea. Verifică-ți conexiunea la internet și încearcă din nou.',
    'canup.action.unreachable':
      'Serverul nu a putut fi accesat. Încearcă din nou în câteva momente.',
    'canup.action.unavailable': 'Această funcție nu este disponibilă.',
    'canup.app.unavailable': 'Această aplicație nu mai este disponibilă.',
    'canup.app.temporarilyUnavailable': 'Această aplicație este temporar indisponibilă.',
    'canup.load.failed': 'Detaliile de facturare nu au putut fi încărcate.',
    'canup.load.creditsFailed': 'Creditele tale nu au putut fi încărcate.',
    'canup.load.retry': 'Încearcă din nou',
  },
  sv: {
    'canup.credits.used':
      '{count, plural, one {{interval, select, daily {Du har använt {used} av {quota} daglig {appName}-kredit} weekly {Du har använt {used} av {quota} veckovis {appName}-kredit} monthly {Du har använt {used} av {quota} månatlig {appName}-kredit} other {Du har använt {used} av {quota} {appName}-kredit}}} other {{interval, select, daily {Du har använt {used} av {quota} dagliga {appName}-krediter} weekly {Du har använt {used} av {quota} veckovisa {appName}-krediter} monthly {Du har använt {used} av {quota} månatliga {appName}-krediter} other {Du har använt {used} av {quota} {appName}-krediter}}}}',
    'canup.credits.exhaustedTitle': 'Dina {appName}-krediter är slut.',
    'canup.credits.exhaustedRefresh': 'Krediterna förnyas den {resetDate}.',
    'canup.credits.buy': 'Skaffa fler {appName}-krediter',
    'canup.subscription.subscribed': 'Du prenumererar på {appName}.',
    'canup.subscription.subscribedToPlan': 'Du prenumererar på {planName}.',
    'canup.subscription.manage': 'Hantera {appName}-prenumeration',
    'canup.subscription.cancelScheduled': 'Prenumerationen avslutas den {cancelDate}.',
    'canup.subscription.trial': 'Du testar {appName}.',
    'canup.subscription.trialEnds': 'Provperioden avslutas den {trialEndDate}.',
    'canup.subscription.trialWontConvert': 'Din prenumeration startar inte efter provperioden.',
    'canup.subscription.pastDueTitle': 'Det finns ett problem med din {appName}-betalning.',
    'canup.subscription.graceEnds':
      'Uppdatera ditt kort senast den {graceEndDate} för att behålla din prenumeration.',
    'canup.subscription.freePlan': 'Du använder {appName}-gratisplanen.',
    'canup.subscription.onPlan': 'Du använder {planName}.',
    'canup.subscription.pausedTitle': 'Din {appName}-prenumeration är pausad.',
    'canup.subscription.unpaidTitle':
      'Din {appName}-prenumeration är spärrad eftersom en betalning är försenad.',
    'canup.subscription.restore':
      'Betala det försenade beloppet för att återaktivera din prenumeration.',
    'canup.subscription.endedAfterFailedPayment':
      'Din prenumeration på {appName} har avslutats eftersom en betalning inte gick igenom.',
    'canup.subscription.subscribe': 'Prenumerera på {appName}',
    'canup.subscription.subscribedAs': 'Prenumererar som {email}.',
    'canup.billing.openFailed': 'Det gick inte att öppna betalsidan. Försök igen.',
    'canup.billing.openInBrowser': 'Öppna appen i en webbläsare för att hantera din plan.',
    'canup.action.failed': 'Det gick inte att slutföra åtgärden. Försök igen.',
    'canup.action.offline':
      'Det gick inte att ansluta. Kontrollera din internetanslutning och försök igen.',
    'canup.action.unreachable': 'Det gick inte att nå servern. Försök igen om en liten stund.',
    'canup.action.unavailable': 'Den här funktionen är inte tillgänglig.',
    'canup.app.unavailable': 'Den här appen är inte längre tillgänglig.',
    'canup.app.temporarilyUnavailable': 'Den här appen är tillfälligt otillgänglig.',
    'canup.load.failed': 'Det gick inte att läsa in faktureringsuppgifterna.',
    'canup.load.creditsFailed': 'Det gick inte att läsa in dina krediter.',
    'canup.load.retry': 'Försök igen',
  },
  th: {
    'canup.credits.used':
      '{interval, select, daily {ใช้เครดิต {appName} รายวันไปแล้ว {used} จาก {quota}} weekly {ใช้เครดิต {appName} รายสัปดาห์ไปแล้ว {used} จาก {quota}} monthly {ใช้เครดิต {appName} รายเดือนไปแล้ว {used} จาก {quota}} other {ใช้เครดิต {appName} ไปแล้ว {used} จาก {quota}}}',
    'canup.credits.exhaustedTitle': 'เครดิต {appName} ของคุณหมดแล้ว',
    'canup.credits.exhaustedRefresh': 'เครดิตจะรีเฟรชในวันที่ {resetDate}',
    'canup.credits.buy': 'รับเครดิต {appName} เพิ่ม',
    'canup.subscription.subscribed': 'คุณสมัครสมาชิก {appName} แล้ว',
    'canup.subscription.subscribedToPlan': 'คุณสมัครสมาชิก {planName} แล้ว',
    'canup.subscription.manage': 'จัดการการสมัครสมาชิก {appName}',
    'canup.subscription.cancelScheduled': 'การสมัครสมาชิกจะสิ้นสุดในวันที่ {cancelDate}',
    'canup.subscription.trial': 'คุณกำลังทดลองใช้ {appName}',
    'canup.subscription.trialEnds': 'การทดลองใช้จะสิ้นสุดในวันที่ {trialEndDate}',
    'canup.subscription.trialWontConvert': 'การสมัครสมาชิกจะไม่เริ่มหลังจากสิ้นสุดการทดลองใช้',
    'canup.subscription.pastDueTitle': 'มีปัญหากับการชำระเงิน {appName} ของคุณ',
    'canup.subscription.graceEnds':
      'อัปเดตบัตรของคุณภายในวันที่ {graceEndDate} เพื่อใช้การสมัครสมาชิกต่อ',
    'canup.subscription.freePlan': 'คุณกำลังใช้แผนฟรีของ {appName}',
    'canup.subscription.onPlan': 'คุณกำลังใช้ {planName}',
    'canup.subscription.pausedTitle': 'การสมัครสมาชิก {appName} ของคุณถูกหยุดไว้ชั่วคราว',
    'canup.subscription.unpaidTitle':
      'การสมัครสมาชิก {appName} ของคุณถูกระงับเนื่องจากมียอดชำระที่เลยกำหนด',
    'canup.subscription.restore': 'ชำระยอดที่เลยกำหนดเพื่อใช้การสมัครสมาชิกได้อีกครั้ง',
    'canup.subscription.endedAfterFailedPayment':
      'การสมัครสมาชิก {appName} ของคุณสิ้นสุดลงแล้ว เนื่องจากการชำระเงินไม่สำเร็จ',
    'canup.subscription.subscribe': 'สมัครสมาชิก {appName}',
    'canup.subscription.subscribedAs': 'สมัครสมาชิกในชื่อ {email}',
    'canup.billing.openFailed': 'ไม่สามารถเปิดหน้าการชำระเงินได้ โปรดลองอีกครั้ง',
    'canup.billing.openInBrowser': 'เปิดแอปนี้ในเว็บเบราว์เซอร์เพื่อจัดการแผนของคุณ',
    'canup.action.failed': 'ไม่สามารถดำเนินการให้เสร็จสิ้นได้ โปรดลองอีกครั้ง',
    'canup.action.offline':
      'ไม่สามารถเชื่อมต่อได้ โปรดตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองอีกครั้ง',
    'canup.action.unreachable': 'ไม่สามารถเข้าถึงเซิร์ฟเวอร์ได้ โปรดลองอีกครั้งในอีกสักครู่',
    'canup.action.unavailable': 'ฟีเจอร์นี้ไม่พร้อมใช้งาน',
    'canup.app.unavailable': 'แอปนี้ไม่พร้อมใช้งานอีกต่อไป',
    'canup.app.temporarilyUnavailable': 'แอปนี้ไม่พร้อมใช้งานชั่วคราว',
    'canup.load.failed': 'ไม่สามารถโหลดรายละเอียดการเรียกเก็บเงินได้',
    'canup.load.creditsFailed': 'ไม่สามารถโหลดเครดิตของคุณได้',
    'canup.load.retry': 'ลองอีกครั้ง',
  },
  tr: {
    'canup.credits.used':
      '{interval, select, daily {Günlük {quota} {appName} kredisinden {used} tanesi kullanıldı} weekly {Haftalık {quota} {appName} kredisinden {used} tanesi kullanıldı} monthly {Aylık {quota} {appName} kredisinden {used} tanesi kullanıldı} other {{quota} {appName} kredisinden {used} tanesi kullanıldı}}',
    'canup.credits.exhaustedTitle': '{appName} krediniz bitti.',
    'canup.credits.exhaustedRefresh': 'Krediler {resetDate} tarihinde yenilenecek.',
    'canup.credits.buy': 'Daha fazla {appName} kredisi alın',
    'canup.subscription.subscribed': '{appName} aboneliğiniz var.',
    'canup.subscription.subscribedToPlan': '{planName} aboneliğiniz var.',
    'canup.subscription.manage': '{appName} aboneliğini yönetin',
    'canup.subscription.cancelScheduled': 'Abonelik {cancelDate} tarihinde sona erecek.',
    'canup.subscription.trial': '{appName} deneme süresindesiniz.',
    'canup.subscription.trialEnds': 'Deneme süresi {trialEndDate} tarihinde sona erecek.',
    'canup.subscription.trialWontConvert': 'Aboneliğiniz deneme süresinden sonra başlamayacak.',
    'canup.subscription.pastDueTitle': '{appName} ödemenizle ilgili bir sorun var.',
    'canup.subscription.graceEnds':
      'Aboneliğinizi korumak için kartınızı {graceEndDate} tarihine kadar güncelleyin.',
    'canup.subscription.freePlan': '{appName} ücretsiz planını kullanıyorsunuz.',
    'canup.subscription.onPlan': '{planName} kullanıyorsunuz.',
    'canup.subscription.pausedTitle': '{appName} aboneliğiniz duraklatıldı.',
    'canup.subscription.unpaidTitle':
      'Gecikmiş bir ödeme nedeniyle {appName} aboneliğiniz askıya alındı.',
    'canup.subscription.restore':
      'Aboneliğinizi yeniden etkinleştirmek için gecikmiş tutarı ödeyin.',
    'canup.subscription.endedAfterFailedPayment':
      '{appName} aboneliğiniz bir ödeme gerçekleşmediği için sona erdi.',
    'canup.subscription.subscribe': '{appName} aboneliği başlatın',
    'canup.subscription.subscribedAs': 'Abonelik hesabı: {email}.',
    'canup.billing.openFailed': 'Ödeme sayfası açılamadı. Lütfen tekrar deneyin.',
    'canup.billing.openInBrowser':
      'Planınızı yönetmek için bu uygulamayı bir web tarayıcısında açın.',
    'canup.action.failed': 'İşlem tamamlanamadı. Lütfen tekrar deneyin.',
    'canup.action.offline':
      'Bağlantı kurulamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
    'canup.action.unreachable': 'Sunucuya ulaşılamadı. Lütfen birazdan tekrar deneyin.',
    'canup.action.unavailable': 'Bu özellik kullanılamıyor.',
    'canup.app.unavailable': 'Bu uygulama artık kullanılamıyor.',
    'canup.app.temporarilyUnavailable': 'Bu uygulama geçici olarak kullanılamıyor.',
    'canup.load.failed': 'Faturalandırma bilgileri yüklenemedi.',
    'canup.load.creditsFailed': 'Kredileriniz yüklenemedi.',
    'canup.load.retry': 'Tekrar dene',
  },
  vi: {
    'canup.credits.used':
      '{interval, select, daily {Đã dùng {used} trên {quota} tín dụng {appName} hằng ngày} weekly {Đã dùng {used} trên {quota} tín dụng {appName} hằng tuần} monthly {Đã dùng {used} trên {quota} tín dụng {appName} hằng tháng} other {Đã dùng {used} trên {quota} tín dụng {appName}}}',
    'canup.credits.exhaustedTitle': 'Bạn đã hết tín dụng {appName}.',
    'canup.credits.exhaustedRefresh': 'Tín dụng sẽ được làm mới vào {resetDate}.',
    'canup.credits.buy': 'Nhận thêm tín dụng {appName}',
    'canup.subscription.subscribed': 'Bạn đã đăng ký gói {appName}.',
    'canup.subscription.subscribedToPlan': 'Bạn đã đăng ký gói {planName}.',
    'canup.subscription.manage': 'Quản lý gói đăng ký {appName}',
    'canup.subscription.cancelScheduled': 'Gói đăng ký sẽ kết thúc vào {cancelDate}.',
    'canup.subscription.trial': 'Bạn đang dùng thử {appName}.',
    'canup.subscription.trialEnds': 'Thời gian dùng thử sẽ kết thúc vào {trialEndDate}.',
    'canup.subscription.trialWontConvert':
      'Gói đăng ký của bạn sẽ không bắt đầu sau thời gian dùng thử.',
    'canup.subscription.pastDueTitle': 'Có sự cố với khoản thanh toán {appName} của bạn.',
    'canup.subscription.graceEnds':
      'Hãy cập nhật thẻ của bạn chậm nhất vào {graceEndDate} để giữ gói đăng ký của bạn.',
    'canup.subscription.freePlan': 'Bạn đang dùng gói miễn phí {appName}.',
    'canup.subscription.onPlan': 'Bạn đang dùng {planName}.',
    'canup.subscription.pausedTitle': 'Gói đăng ký {appName} của bạn đang tạm dừng.',
    'canup.subscription.unpaidTitle':
      'Gói đăng ký {appName} của bạn đang bị tạm ngưng do có khoản thanh toán quá hạn.',
    'canup.subscription.restore': 'Hãy thanh toán khoản quá hạn để kích hoạt lại gói đăng ký.',
    'canup.subscription.endedAfterFailedPayment':
      'Gói đăng ký {appName} của bạn đã kết thúc vì một khoản thanh toán không thành công.',
    'canup.subscription.subscribe': 'Đăng ký {appName}',
    'canup.subscription.subscribedAs': 'Đã đăng ký bằng {email}.',
    'canup.billing.openFailed': 'Không thể mở trang thanh toán. Vui lòng thử lại.',
    'canup.billing.openInBrowser': 'Mở ứng dụng này trong trình duyệt web để quản lý gói của bạn.',
    'canup.action.failed': 'Không thể hoàn tất thao tác. Vui lòng thử lại.',
    'canup.action.offline': 'Không thể kết nối. Vui lòng kiểm tra kết nối internet và thử lại.',
    'canup.action.unreachable': 'Không thể kết nối tới máy chủ. Vui lòng thử lại sau giây lát.',
    'canup.action.unavailable': 'Tính năng này không khả dụng.',
    'canup.app.unavailable': 'Ứng dụng này không còn khả dụng.',
    'canup.app.temporarilyUnavailable': 'Ứng dụng này tạm thời không khả dụng.',
    'canup.load.failed': 'Không thể tải thông tin thanh toán.',
    'canup.load.creditsFailed': 'Không thể tải tín dụng của bạn.',
    'canup.load.retry': 'Thử lại',
  },
};

const NO_TRANSLATIONS: Record<string, string> = {};

/** The translations' keys, lower-cased, to match a locale whatever its case. */
const KEYS_BY_LOWER = new Map(Object.keys(translations).map((key) => [key.toLowerCase(), key]));

/**
 * Returns translated messages for the given locale. Canva gives a region-tagged
 * locale ("ja-JP"); the translations are keyed by language, with a region only
 * where Canva has two variants of one language ("es-419", "pt-BR"). So: the
 * exact locale, then its language, then another variant of that language.
 * Returns an empty object for English or unknown locales, causing react-intl to
 * fall back to `defaultMessage`.
 */
export function getTranslations(locale: string): Record<string, string> {
  const wanted = locale.toLowerCase().replaceAll('_', '-');
  const language = wanted.split('-')[0] ?? wanted;
  const key =
    KEYS_BY_LOWER.get(wanted) ??
    KEYS_BY_LOWER.get(language) ??
    [...KEYS_BY_LOWER.entries()].find(([lower]) => lower.startsWith(`${language}-`))?.[1];
  return key != null ? (translations[key] ?? NO_TRANSLATIONS) : NO_TRANSLATIONS;
}
