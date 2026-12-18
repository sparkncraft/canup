/**
 * SDK-owned translations for the non-English Canva locales. English is omitted —
 * react-intl uses each message's `defaultMessage`.
 *
 * Every message is translated in every supported locale (a test pins full
 * coverage and ICU-placeholder parity against the English source). Each locale
 * has had a native-fluent review pass for grammar, register, and terminology;
 * the `ar` and `th` entries, and `canup.action.*`,
 * `canup.billing.openInBrowser`, `canup.subscription.onPlan`,
 * `canup.subscription.pausedTitle`, `canup.subscription.unpaidTitle`,
 * `canup.subscription.graceEnds`, `canup.subscription.graceEndsForPlan` and
 * `canup.subscription.subscribedAs` in every locale, still warrant a final
 * native spot-check before a public stable release.
 *
 * `canup.credits.remaining` carries an ICU `select` on the refresh interval:
 * the daily/weekly/monthly arms inflect the cadence as an adjective on "credits"
 * for that locale, and the `other` arm (lifetime / unset) drops the cadence word.
 */
const translations: Record<string, Record<string, string>> = {
  ar: {
    'canup.credits.remaining':
      '{interval, select, daily {بقي لديك {remaining} من أصل {quota} من رصيد {appName} اليومي} weekly {بقي لديك {remaining} من أصل {quota} من رصيد {appName} الأسبوعي} monthly {بقي لديك {remaining} من أصل {quota} من رصيد {appName} الشهري} other {بقي لديك {remaining} من أصل {quota} من رصيد {appName}}}',
    'canup.credits.exhaustedTitle': 'لقد نفد رصيدك في {appName}.',
    'canup.credits.exhaustedRefresh': 'يتجدّد الرصيد في {resetDate}.',
    'canup.credits.buy': 'شراء رصيد {appName}',
    'canup.subscription.subscribed': 'أنت مشترك في {appName}.',
    'canup.subscription.subscribedToPlan': 'أنت مشترك في {appName} {planName}.',
    'canup.subscription.manage': 'إدارة الاشتراك في {appName}',
    'canup.subscription.cancelScheduled': 'ينتهي الاشتراك في {cancelDate}.',
    'canup.subscription.trial': 'أنت تستخدم النسخة التجريبية من {appName}.',
    'canup.subscription.trialEnds': 'تنتهي الفترة التجريبية في {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'هناك مشكلة في عملية الدفع الخاصة بـ {appName}.',
    'canup.subscription.graceEnds':
      'حدّث بطاقتك في موعد أقصاه {graceEndDate} للاحتفاظ باشتراكك في {appName}.',
    'canup.subscription.graceEndsForPlan':
      'حدّث بطاقتك في موعد أقصاه {graceEndDate} للاحتفاظ بـ {appName} {planName}.',
    'canup.subscription.freePlan': 'أنت تستخدم الخطة المجانية من {appName}.',
    'canup.subscription.onPlan': 'أنت تستخدم {appName} {planName}.',
    'canup.subscription.pausedTitle': 'اشتراكك في {appName} متوقف مؤقتًا.',
    'canup.subscription.unpaidTitle': 'اشتراكك في {appName} معلّق بسبب دفعة متأخرة.',
    'canup.subscription.subscribe': 'الاشتراك في {appName}',
    'canup.subscription.subscribedAs': 'الاشتراك باسم {email}.',
    'canup.billing.openFailed': 'تعذّر فتح صفحة الفوترة. يُرجى المحاولة مرة أخرى.',
    'canup.billing.openInBrowser': 'افتح هذا التطبيق في متصفح ويب لإدارة خطتك.',
    'canup.action.failed': 'تعذّر إتمام العملية. يُرجى المحاولة مرة أخرى.',
    'canup.action.offline': 'تعذّر الاتصال. يُرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.',
  },
  de: {
    'canup.credits.remaining':
      '{interval, select, daily {{remaining} von {quota} tägliche {appName}-Credits übrig} weekly {{remaining} von {quota} wöchentliche {appName}-Credits übrig} monthly {{remaining} von {quota} monatliche {appName}-Credits übrig} other {{remaining} von {quota} {appName}-Credits übrig}}',
    'canup.credits.exhaustedTitle': 'Deine {appName}-Credits sind aufgebraucht.',
    'canup.credits.exhaustedRefresh': 'Credits werden am {resetDate} erneuert.',
    'canup.credits.buy': '{appName}-Credits kaufen',
    'canup.subscription.subscribed': 'Du hast {appName} abonniert.',
    'canup.subscription.subscribedToPlan': 'Du hast {appName} {planName} abonniert.',
    'canup.subscription.manage': '{appName}-Abonnement verwalten',
    'canup.subscription.cancelScheduled': 'Abonnement endet am {cancelDate}.',
    'canup.subscription.trial': 'Du testest {appName}.',
    'canup.subscription.trialEnds': 'Testphase endet am {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'Es gibt ein Problem mit deiner {appName}-Zahlung.',
    'canup.subscription.graceEnds':
      'Aktualisiere deine Karte bis zum {graceEndDate}, um dein {appName}-Abonnement zu behalten.',
    'canup.subscription.graceEndsForPlan':
      'Aktualisiere deine Karte bis zum {graceEndDate}, um {appName} {planName} zu behalten.',
    'canup.subscription.freePlan': 'Du nutzt den kostenlosen {appName}-Tarif.',
    'canup.subscription.onPlan': 'Du nutzt {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Dein {appName}-Abonnement ist pausiert.',
    'canup.subscription.unpaidTitle':
      'Dein {appName}-Abonnement ist ausgesetzt, weil eine Zahlung überfällig ist.',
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
  },
  es: {
    'canup.credits.remaining':
      '{interval, select, daily {Te quedan {remaining} de {quota} créditos diarios de {appName}} weekly {Te quedan {remaining} de {quota} créditos semanales de {appName}} monthly {Te quedan {remaining} de {quota} créditos mensuales de {appName}} other {Te quedan {remaining} de {quota} créditos de {appName}}}',
    'canup.credits.exhaustedTitle': 'Te has quedado sin créditos de {appName}.',
    'canup.credits.exhaustedRefresh': 'Los créditos se renuevan el {resetDate}.',
    'canup.credits.buy': 'Comprar créditos de {appName}',
    'canup.subscription.subscribed': 'Tienes una suscripción a {appName}.',
    'canup.subscription.subscribedToPlan': 'Tienes una suscripción a {appName} {planName}.',
    'canup.subscription.manage': 'Gestionar la suscripción a {appName}',
    'canup.subscription.cancelScheduled': 'La suscripción finaliza el {cancelDate}.',
    'canup.subscription.trial': 'Tienes una prueba de {appName}.',
    'canup.subscription.trialEnds': 'La prueba finaliza el {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'Hay un problema con tu pago de {appName}.',
    'canup.subscription.graceEnds':
      'Actualiza tu tarjeta a más tardar el {graceEndDate} para conservar tu suscripción a {appName}.',
    'canup.subscription.graceEndsForPlan':
      'Actualiza tu tarjeta a más tardar el {graceEndDate} para conservar {appName} {planName}.',
    'canup.subscription.freePlan': 'Estás en el plan gratuito de {appName}.',
    'canup.subscription.onPlan': 'Estás en {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Tu suscripción a {appName} está en pausa.',
    'canup.subscription.unpaidTitle':
      'Tu suscripción a {appName} está suspendida porque hay un pago vencido.',
    'canup.subscription.subscribe': 'Suscribirse a {appName}',
    'canup.subscription.subscribedAs': 'Suscripción a nombre de {email}.',
    'canup.billing.openFailed': 'No se pudo abrir la página de pago. Inténtalo de nuevo.',
    'canup.billing.openInBrowser': 'Abre esta app en un navegador web para gestionar tu plan.',
    'canup.action.failed': 'No se pudo completar la acción. Inténtalo de nuevo.',
    'canup.action.offline':
      'No se pudo conectar. Comprueba tu conexión a internet e inténtalo de nuevo.',
  },
  'es-419': {
    'canup.credits.remaining':
      '{interval, select, daily {Te quedan {remaining} de {quota} créditos diarios de {appName}} weekly {Te quedan {remaining} de {quota} créditos semanales de {appName}} monthly {Te quedan {remaining} de {quota} créditos mensuales de {appName}} other {Te quedan {remaining} de {quota} créditos de {appName}}}',
    'canup.credits.exhaustedTitle': 'Te quedaste sin créditos de {appName}.',
    'canup.credits.exhaustedRefresh': 'Los créditos se renuevan el {resetDate}.',
    'canup.credits.buy': 'Comprar créditos de {appName}',
    'canup.subscription.subscribed': 'Tienes una suscripción a {appName}.',
    'canup.subscription.subscribedToPlan': 'Tienes una suscripción a {appName} {planName}.',
    'canup.subscription.manage': 'Administrar la suscripción a {appName}',
    'canup.subscription.cancelScheduled': 'La suscripción termina el {cancelDate}.',
    'canup.subscription.trial': 'Estás en una prueba de {appName}.',
    'canup.subscription.trialEnds': 'La prueba termina el {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'Hay un problema con tu pago de {appName}.',
    'canup.subscription.graceEnds':
      'Actualiza tu tarjeta a más tardar el {graceEndDate} para conservar tu suscripción a {appName}.',
    'canup.subscription.graceEndsForPlan':
      'Actualiza tu tarjeta a más tardar el {graceEndDate} para conservar {appName} {planName}.',
    'canup.subscription.freePlan': 'Estás en el plan gratuito de {appName}.',
    'canup.subscription.onPlan': 'Estás en {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Tu suscripción a {appName} está en pausa.',
    'canup.subscription.unpaidTitle':
      'Tu suscripción a {appName} está suspendida porque hay un pago vencido.',
    'canup.subscription.subscribe': 'Suscribirse a {appName}',
    'canup.subscription.subscribedAs': 'Suscripción a nombre de {email}.',
    'canup.billing.openFailed': 'No se pudo abrir la página de pago. Vuelve a intentarlo.',
    'canup.billing.openInBrowser': 'Abre esta app en un navegador web para administrar tu plan.',
    'canup.action.failed': 'No se pudo completar la acción. Vuelve a intentarlo.',
    'canup.action.offline':
      'No se pudo conectar. Revisa tu conexión a internet y vuelve a intentarlo.',
  },
  fr: {
    'canup.credits.remaining':
      '{interval, select, daily {Il vous reste {remaining} sur {quota} crédits {appName} quotidiens} weekly {Il vous reste {remaining} sur {quota} crédits {appName} hebdomadaires} monthly {Il vous reste {remaining} sur {quota} crédits {appName} mensuels} other {Il vous reste {remaining} sur {quota} crédits {appName}}}',
    'canup.credits.exhaustedTitle': "Vous n'avez plus de crédits {appName}.",
    'canup.credits.exhaustedRefresh': 'Les crédits se renouvellent le {resetDate}.',
    'canup.credits.buy': 'Acheter des crédits {appName}',
    'canup.subscription.subscribed': 'Vous êtes abonné(e) à {appName}.',
    'canup.subscription.subscribedToPlan': 'Vous êtes abonné(e) à {appName} {planName}.',
    'canup.subscription.manage': "Gérer l'abonnement {appName}",
    'canup.subscription.cancelScheduled': "L'abonnement prend fin le {cancelDate}.",
    'canup.subscription.trial': "Vous bénéficiez d'un essai de {appName}.",
    'canup.subscription.trialEnds': "L'essai prend fin le {trialEndDate}.",
    'canup.subscription.pastDueTitle': 'Un problème est survenu avec votre paiement {appName}.',
    'canup.subscription.graceEnds':
      'Mettez à jour votre carte au plus tard le {graceEndDate} pour conserver votre abonnement {appName}.',
    'canup.subscription.graceEndsForPlan':
      'Mettez à jour votre carte au plus tard le {graceEndDate} pour conserver {appName} {planName}.',
    'canup.subscription.freePlan': 'Vous utilisez le forfait gratuit de {appName}.',
    'canup.subscription.onPlan': 'Vous utilisez {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Votre abonnement {appName} est en pause.',
    'canup.subscription.unpaidTitle':
      "Votre abonnement {appName} est suspendu en raison d'un paiement en retard.",
    'canup.subscription.subscribe': "S'abonner à {appName}",
    'canup.subscription.subscribedAs': 'Abonnement au nom de {email}.',
    'canup.billing.openFailed': "Impossible d'ouvrir la page de paiement. Veuillez réessayer.",
    'canup.billing.openInBrowser':
      'Ouvrez cette application dans un navigateur web pour gérer votre forfait.',
    'canup.action.failed': "Impossible de terminer l'opération. Veuillez réessayer.",
    'canup.action.offline':
      'Impossible de se connecter. Vérifiez votre connexion Internet et réessayez.',
  },
  id: {
    'canup.credits.remaining':
      '{interval, select, daily {Tersisa {remaining} dari {quota} kredit {appName} harian} weekly {Tersisa {remaining} dari {quota} kredit {appName} mingguan} monthly {Tersisa {remaining} dari {quota} kredit {appName} bulanan} other {Tersisa {remaining} dari {quota} kredit {appName}}}',
    'canup.credits.exhaustedTitle': 'Kredit {appName} Anda telah habis.',
    'canup.credits.exhaustedRefresh': 'Kredit akan diperbarui pada {resetDate}.',
    'canup.credits.buy': 'Beli kredit {appName}',
    'canup.subscription.subscribed': 'Anda berlangganan {appName}.',
    'canup.subscription.subscribedToPlan': 'Anda berlangganan {appName} {planName}.',
    'canup.subscription.manage': 'Kelola langganan {appName}',
    'canup.subscription.cancelScheduled': 'Langganan berakhir pada {cancelDate}.',
    'canup.subscription.trial': 'Anda sedang menjalani uji coba {appName}.',
    'canup.subscription.trialEnds': 'Uji coba berakhir pada {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'Ada masalah dengan pembayaran {appName} Anda.',
    'canup.subscription.graceEnds':
      'Perbarui kartu Anda paling lambat {graceEndDate} agar langganan {appName} Anda tetap aktif.',
    'canup.subscription.graceEndsForPlan':
      'Perbarui kartu Anda paling lambat {graceEndDate} agar tetap dapat menggunakan {appName} {planName}.',
    'canup.subscription.freePlan': 'Anda menggunakan paket gratis {appName}.',
    'canup.subscription.onPlan': 'Anda menggunakan {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Langganan {appName} Anda dijeda.',
    'canup.subscription.unpaidTitle':
      'Langganan {appName} Anda ditangguhkan karena ada pembayaran yang terlambat.',
    'canup.subscription.subscribe': 'Berlangganan {appName}',
    'canup.subscription.subscribedAs': 'Berlangganan sebagai {email}.',
    'canup.billing.openFailed': 'Tidak dapat membuka halaman pembayaran. Coba lagi.',
    'canup.billing.openInBrowser': 'Buka aplikasi ini di browser web untuk mengelola paket Anda.',
    'canup.action.failed': 'Tidak dapat menyelesaikan tindakan ini. Coba lagi.',
    'canup.action.offline': 'Tidak dapat terhubung. Periksa koneksi internet Anda, lalu coba lagi.',
  },
  it: {
    'canup.credits.remaining':
      '{interval, select, daily {Ti rimangono {remaining} crediti giornalieri {appName} su {quota}} weekly {Ti rimangono {remaining} crediti settimanali {appName} su {quota}} monthly {Ti rimangono {remaining} crediti mensili {appName} su {quota}} other {Ti rimangono {remaining} crediti {appName} su {quota}}}',
    'canup.credits.exhaustedTitle': 'Hai esaurito i crediti {appName}.',
    'canup.credits.exhaustedRefresh': 'I crediti si rinnovano in data {resetDate}.',
    'canup.credits.buy': 'Acquista crediti {appName}',
    'canup.subscription.subscribed': 'Hai un abbonamento a {appName}.',
    'canup.subscription.subscribedToPlan': 'Hai un abbonamento a {appName} {planName}.',
    'canup.subscription.manage': "Gestisci l'abbonamento a {appName}",
    'canup.subscription.cancelScheduled': "L'abbonamento termina in data {cancelDate}.",
    'canup.subscription.trial': 'Hai una prova gratuita di {appName}.',
    'canup.subscription.trialEnds': 'La prova termina in data {trialEndDate}.',
    'canup.subscription.pastDueTitle': "C'è un problema con il pagamento di {appName}.",
    'canup.subscription.graceEnds':
      'Aggiorna la tua carta entro {graceEndDate} per mantenere il tuo abbonamento a {appName}.',
    'canup.subscription.graceEndsForPlan':
      'Aggiorna la tua carta entro {graceEndDate} per mantenere {appName} {planName}.',
    'canup.subscription.freePlan': 'Usi il piano gratuito di {appName}.',
    'canup.subscription.onPlan': 'Usi {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Il tuo abbonamento a {appName} è in pausa.',
    'canup.subscription.unpaidTitle':
      'Il tuo abbonamento a {appName} è sospeso perché un pagamento è scaduto.',
    'canup.subscription.subscribe': 'Abbonati a {appName}',
    'canup.subscription.subscribedAs': 'Abbonamento intestato a {email}.',
    'canup.billing.openFailed': 'Impossibile aprire la pagina di pagamento. Riprova.',
    'canup.billing.openInBrowser': 'Apri questa app in un browser web per gestire il tuo piano.',
    'canup.action.failed': "Impossibile completare l'operazione. Riprova.",
    'canup.action.offline':
      'Impossibile connettersi. Controlla la connessione a Internet e riprova.',
  },
  ja: {
    'canup.credits.remaining':
      '{interval, select, daily {{appName} の日次クレジット残り {remaining}/{quota}} weekly {{appName} の週次クレジット残り {remaining}/{quota}} monthly {{appName} の月次クレジット残り {remaining}/{quota}} other {{appName} クレジット残り {remaining}/{quota}}}',
    'canup.credits.exhaustedTitle': '{appName} のクレジットを使い切りました。',
    'canup.credits.exhaustedRefresh': 'クレジットは{resetDate}に更新されます。',
    'canup.credits.buy': '{appName} クレジットを購入',
    'canup.subscription.subscribed': '{appName} のサブスクリプションに登録済みです。',
    'canup.subscription.subscribedToPlan':
      '{appName} {planName} のサブスクリプションに登録済みです。',
    'canup.subscription.manage': '{appName} のサブスクリプションを管理',
    'canup.subscription.cancelScheduled': 'サブスクリプションは{cancelDate}に終了します。',
    'canup.subscription.trial': '{appName} の無料トライアル中です。',
    'canup.subscription.trialEnds': 'トライアルは{trialEndDate}に終了します。',
    'canup.subscription.pastDueTitle': '{appName} のお支払いに問題があります。',
    'canup.subscription.graceEnds':
      '{appName} のサブスクリプションを継続するには、{graceEndDate}までにカード情報を更新してください。',
    'canup.subscription.graceEndsForPlan':
      '{appName} {planName} を継続するには、{graceEndDate}までにカード情報を更新してください。',
    'canup.subscription.freePlan': '{appName} の無料プランをご利用中です。',
    'canup.subscription.onPlan': '{appName} {planName} をご利用中です。',
    'canup.subscription.pausedTitle': '{appName} のサブスクリプションは一時停止中です。',
    'canup.subscription.unpaidTitle':
      'お支払いの期限が過ぎているため、{appName} のサブスクリプションは保留中です。',
    'canup.subscription.subscribe': '{appName} のサブスクリプションに登録',
    'canup.subscription.subscribedAs': '{email} で登録済み',
    'canup.billing.openFailed': '請求ページを開けませんでした。もう一度お試しください。',
    'canup.billing.openInBrowser':
      'プランを管理するには、ウェブブラウザでこのアプリを開いてください。',
    'canup.action.failed': '処理を完了できませんでした。もう一度お試しください。',
    'canup.action.offline':
      '接続できませんでした。インターネット接続を確認して、もう一度お試しください。',
  },
  ko: {
    'canup.credits.remaining':
      '{interval, select, daily {{appName} 일간 크레딧 {quota}개 중 {remaining}개 남음} weekly {{appName} 주간 크레딧 {quota}개 중 {remaining}개 남음} monthly {{appName} 월간 크레딧 {quota}개 중 {remaining}개 남음} other {{appName} 크레딧 {quota}개 중 {remaining}개 남음}}',
    'canup.credits.exhaustedTitle': '{appName} 크레딧을 모두 사용했습니다.',
    'canup.credits.exhaustedRefresh': '크레딧은 {resetDate}에 갱신됩니다.',
    'canup.credits.buy': '{appName} 크레딧 구매',
    'canup.subscription.subscribed': '{appName}을(를) 구독 중입니다.',
    'canup.subscription.subscribedToPlan': '{appName} {planName}을(를) 구독 중입니다.',
    'canup.subscription.manage': '{appName} 구독 관리',
    'canup.subscription.cancelScheduled': '구독이 {cancelDate}에 종료됩니다.',
    'canup.subscription.trial': '{appName} 무료 체험을 이용 중입니다.',
    'canup.subscription.trialEnds': '무료 체험이 {trialEndDate}에 종료됩니다.',
    'canup.subscription.pastDueTitle': '{appName} 결제에 문제가 있습니다.',
    'canup.subscription.graceEnds':
      '{appName} 구독을 유지하려면 {graceEndDate}까지 카드 정보를 업데이트하세요.',
    'canup.subscription.graceEndsForPlan':
      '{appName} {planName}을(를) 유지하려면 {graceEndDate}까지 카드 정보를 업데이트하세요.',
    'canup.subscription.freePlan': '{appName} 무료 요금제를 이용 중입니다.',
    'canup.subscription.onPlan': '{appName} {planName}을(를) 이용 중입니다.',
    'canup.subscription.pausedTitle': '{appName} 구독이 일시 중지되었습니다.',
    'canup.subscription.unpaidTitle': '결제가 연체되어 {appName} 구독이 보류되었습니다.',
    'canup.subscription.subscribe': '{appName} 구독',
    'canup.subscription.subscribedAs': '{email} 계정으로 구독 중',
    'canup.billing.openFailed': '결제 페이지를 열 수 없습니다. 다시 시도해 주세요.',
    'canup.billing.openInBrowser': '요금제를 관리하려면 웹 브라우저에서 이 앱을 여세요.',
    'canup.action.failed': '작업을 완료할 수 없습니다. 다시 시도해 주세요.',
    'canup.action.offline': '연결할 수 없습니다. 인터넷 연결을 확인한 후 다시 시도해 주세요.',
  },
  ms: {
    'canup.credits.remaining':
      '{interval, select, daily {Tinggal {remaining} daripada {quota} kredit {appName} harian} weekly {Tinggal {remaining} daripada {quota} kredit {appName} mingguan} monthly {Tinggal {remaining} daripada {quota} kredit {appName} bulanan} other {Tinggal {remaining} daripada {quota} kredit {appName}}}',
    'canup.credits.exhaustedTitle': 'Kredit {appName} anda telah habis.',
    'canup.credits.exhaustedRefresh': 'Kredit akan diperbaharui pada {resetDate}.',
    'canup.credits.buy': 'Beli kredit {appName}',
    'canup.subscription.subscribed': 'Anda telah melanggan {appName}.',
    'canup.subscription.subscribedToPlan': 'Anda telah melanggan {appName} {planName}.',
    'canup.subscription.manage': 'Urus langganan {appName}',
    'canup.subscription.cancelScheduled': 'Langganan tamat pada {cancelDate}.',
    'canup.subscription.trial': 'Anda sedang dalam tempoh percubaan {appName}.',
    'canup.subscription.trialEnds': 'Percubaan tamat pada {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'Terdapat masalah dengan pembayaran {appName} anda.',
    'canup.subscription.graceEnds':
      'Kemas kini kad anda paling lambat {graceEndDate} untuk mengekalkan langganan {appName} anda.',
    'canup.subscription.graceEndsForPlan':
      'Kemas kini kad anda paling lambat {graceEndDate} untuk terus menggunakan {appName} {planName}.',
    'canup.subscription.freePlan': 'Anda menggunakan pelan percuma {appName}.',
    'canup.subscription.onPlan': 'Anda menggunakan {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Langganan {appName} anda dijeda.',
    'canup.subscription.unpaidTitle':
      'Langganan {appName} anda digantung kerana terdapat bayaran yang tertunggak.',
    'canup.subscription.subscribe': 'Langgan {appName}',
    'canup.subscription.subscribedAs': 'Melanggan sebagai {email}.',
    'canup.billing.openFailed': 'Tidak dapat membuka halaman pembayaran. Cuba lagi.',
    'canup.billing.openInBrowser': 'Buka aplikasi ini dalam pelayar web untuk mengurus pelan anda.',
    'canup.action.failed': 'Tidak dapat menyelesaikan tindakan ini. Cuba lagi.',
    'canup.action.offline': 'Tidak dapat menyambung. Semak sambungan internet anda dan cuba lagi.',
  },
  nl: {
    'canup.credits.remaining':
      '{interval, select, daily {{remaining} van {quota} dagelijkse {appName}-credits over} weekly {{remaining} van {quota} wekelijkse {appName}-credits over} monthly {{remaining} van {quota} maandelijkse {appName}-credits over} other {{remaining} van {quota} {appName}-credits over}}',
    'canup.credits.exhaustedTitle': 'Je {appName}-credits zijn op.',
    'canup.credits.exhaustedRefresh': 'Credits worden vernieuwd op {resetDate}.',
    'canup.credits.buy': '{appName}-credits kopen',
    'canup.subscription.subscribed': 'Je bent geabonneerd op {appName}.',
    'canup.subscription.subscribedToPlan': 'Je bent geabonneerd op {appName} {planName}.',
    'canup.subscription.manage': '{appName}-abonnement beheren',
    'canup.subscription.cancelScheduled': 'Abonnement eindigt op {cancelDate}.',
    'canup.subscription.trial': 'Je gebruikt een proefperiode van {appName}.',
    'canup.subscription.trialEnds': 'Proefperiode eindigt op {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'Er is een probleem met je betaling voor {appName}.',
    'canup.subscription.graceEnds':
      'Werk je kaart uiterlijk op {graceEndDate} bij om je abonnement op {appName} te behouden.',
    'canup.subscription.graceEndsForPlan':
      'Werk je kaart uiterlijk op {graceEndDate} bij om {appName} {planName} te behouden.',
    'canup.subscription.freePlan': 'Je gebruikt het gratis abonnement van {appName}.',
    'canup.subscription.onPlan': 'Je gebruikt {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Je abonnement op {appName} is gepauzeerd.',
    'canup.subscription.unpaidTitle':
      'Je abonnement op {appName} is opgeschort omdat een betaling achterstallig is.',
    'canup.subscription.subscribe': 'Abonneren op {appName}',
    'canup.subscription.subscribedAs': 'Geabonneerd als {email}.',
    'canup.billing.openFailed': 'Kan de betaalpagina niet openen. Probeer het opnieuw.',
    'canup.billing.openInBrowser': 'Open deze app in een webbrowser om je abonnement te beheren.',
    'canup.action.failed': 'Dat is niet gelukt. Probeer het opnieuw.',
    'canup.action.offline':
      'Kan geen verbinding maken. Controleer je internetverbinding en probeer het opnieuw.',
  },
  pl: {
    'canup.credits.remaining':
      '{interval, select, daily {Pozostało {remaining} z {quota} dziennych kredytów {appName}} weekly {Pozostało {remaining} z {quota} tygodniowych kredytów {appName}} monthly {Pozostało {remaining} z {quota} miesięcznych kredytów {appName}} other {Pozostało {remaining} z {quota} kredytów {appName}}}',
    'canup.credits.exhaustedTitle': 'Nie masz już kredytów {appName}.',
    'canup.credits.exhaustedRefresh': 'Kredyty odnowią się {resetDate}.',
    'canup.credits.buy': 'Kup kredyty {appName}',
    'canup.subscription.subscribed': 'Masz subskrypcję {appName}.',
    'canup.subscription.subscribedToPlan': 'Masz subskrypcję {appName} {planName}.',
    'canup.subscription.manage': 'Zarządzaj subskrypcją {appName}',
    'canup.subscription.cancelScheduled': 'Subskrypcja kończy się {cancelDate}.',
    'canup.subscription.trial': 'Korzystasz z wersji próbnej {appName}.',
    'canup.subscription.trialEnds': 'Wersja próbna kończy się {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'Wystąpił problem z płatnością za {appName}.',
    'canup.subscription.graceEnds':
      'Zaktualizuj kartę do {graceEndDate}, aby zachować subskrypcję {appName}.',
    'canup.subscription.graceEndsForPlan':
      'Zaktualizuj kartę do {graceEndDate}, aby zachować {appName} {planName}.',
    'canup.subscription.freePlan': 'Korzystasz z darmowego planu {appName}.',
    'canup.subscription.onPlan': 'Korzystasz z {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Twoja subskrypcja {appName} jest wstrzymana.',
    'canup.subscription.unpaidTitle':
      'Twoja subskrypcja {appName} jest zawieszona z powodu zaległej płatności.',
    'canup.subscription.subscribe': 'Subskrybuj {appName}',
    'canup.subscription.subscribedAs': 'Subskrypcja przypisana do {email}.',
    'canup.billing.openFailed': 'Nie można otworzyć strony płatności. Spróbuj ponownie.',
    'canup.billing.openInBrowser':
      'Otwórz tę aplikację w przeglądarce internetowej, aby zarządzać swoim planem.',
    'canup.action.failed': 'Nie udało się wykonać tej czynności. Spróbuj ponownie.',
    'canup.action.offline':
      'Nie można nawiązać połączenia. Sprawdź połączenie z internetem i spróbuj ponownie.',
  },
  'pt-BR': {
    'canup.credits.remaining':
      '{interval, select, daily {Restam {remaining} de {quota} créditos diários do {appName}} weekly {Restam {remaining} de {quota} créditos semanais do {appName}} monthly {Restam {remaining} de {quota} créditos mensais do {appName}} other {Restam {remaining} de {quota} créditos do {appName}}}',
    'canup.credits.exhaustedTitle': 'Seus créditos do {appName} acabaram.',
    'canup.credits.exhaustedRefresh': 'Os créditos são renovados em {resetDate}.',
    'canup.credits.buy': 'Comprar créditos do {appName}',
    'canup.subscription.subscribed': 'Você é assinante do {appName}.',
    'canup.subscription.subscribedToPlan': 'Você é assinante do {appName} {planName}.',
    'canup.subscription.manage': 'Gerenciar assinatura do {appName}',
    'canup.subscription.cancelScheduled': 'A assinatura termina em {cancelDate}.',
    'canup.subscription.trial': 'Você está em um período de avaliação do {appName}.',
    'canup.subscription.trialEnds': 'O período de avaliação termina em {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'Há um problema com seu pagamento do {appName}.',
    'canup.subscription.graceEnds':
      'Atualize seu cartão até {graceEndDate} para manter sua assinatura do {appName}.',
    'canup.subscription.graceEndsForPlan':
      'Atualize seu cartão até {graceEndDate} para manter o {appName} {planName}.',
    'canup.subscription.freePlan': 'Você está no plano gratuito do {appName}.',
    'canup.subscription.onPlan': 'Você está no {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Sua assinatura do {appName} está pausada.',
    'canup.subscription.unpaidTitle':
      'Sua assinatura do {appName} está suspensa porque há um pagamento em atraso.',
    'canup.subscription.subscribe': 'Assinar o {appName}',
    'canup.subscription.subscribedAs': 'Assinatura em nome de {email}.',
    'canup.billing.openFailed': 'Não foi possível abrir a página de pagamento. Tente novamente.',
    'canup.billing.openInBrowser': 'Abra este app em um navegador da web para gerenciar seu plano.',
    'canup.action.failed': 'Não foi possível concluir a ação. Tente novamente.',
    'canup.action.offline':
      'Não foi possível conectar. Verifique sua conexão com a internet e tente novamente.',
  },
  ro: {
    'canup.credits.remaining':
      '{interval, select, daily {Ți-au rămas {remaining} din {quota} credite {appName} zilnice} weekly {Ți-au rămas {remaining} din {quota} credite {appName} săptămânale} monthly {Ți-au rămas {remaining} din {quota} credite {appName} lunare} other {Ți-au rămas {remaining} din {quota} credite {appName}}}',
    'canup.credits.exhaustedTitle': 'Nu mai ai credite {appName}.',
    'canup.credits.exhaustedRefresh': 'Creditele se reînnoiesc pe {resetDate}.',
    'canup.credits.buy': 'Cumpără credite {appName}',
    'canup.subscription.subscribed': 'Ești abonat(ă) la {appName}.',
    'canup.subscription.subscribedToPlan': 'Ești abonat(ă) la {appName} {planName}.',
    'canup.subscription.manage': 'Gestionează abonamentul la {appName}',
    'canup.subscription.cancelScheduled': 'Abonamentul se încheie pe {cancelDate}.',
    'canup.subscription.trial': 'Ești în perioada de probă pentru {appName}.',
    'canup.subscription.trialEnds': 'Perioada de probă se încheie pe {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'Există o problemă cu plata ta pentru {appName}.',
    'canup.subscription.graceEnds':
      'Actualizează-ți cardul până pe {graceEndDate} ca să-ți păstrezi abonamentul la {appName}.',
    'canup.subscription.graceEndsForPlan':
      'Actualizează-ți cardul până pe {graceEndDate} ca să păstrezi {appName} {planName}.',
    'canup.subscription.freePlan': 'Ești pe planul gratuit {appName}.',
    'canup.subscription.onPlan': 'Folosești {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Abonamentul tău {appName} este întrerupt temporar.',
    'canup.subscription.unpaidTitle':
      'Abonamentul tău {appName} este suspendat din cauza unei plăți restante.',
    'canup.subscription.subscribe': 'Abonează-te la {appName}',
    'canup.subscription.subscribedAs': 'Abonament asociat cu {email}.',
    'canup.billing.openFailed': 'Pagina de plată nu a putut fi deschisă. Încearcă din nou.',
    'canup.billing.openInBrowser':
      'Deschide această aplicație într-un browser web pentru a-ți gestiona planul.',
    'canup.action.failed': 'Acțiunea nu a putut fi finalizată. Încearcă din nou.',
    'canup.action.offline':
      'Nu s-a putut realiza conexiunea. Verifică-ți conexiunea la internet și încearcă din nou.',
  },
  sv: {
    'canup.credits.remaining':
      '{interval, select, daily {{remaining} av {quota} dagliga {appName}-krediter kvar} weekly {{remaining} av {quota} veckovisa {appName}-krediter kvar} monthly {{remaining} av {quota} månatliga {appName}-krediter kvar} other {{remaining} av {quota} {appName}-krediter kvar}}',
    'canup.credits.exhaustedTitle': 'Dina {appName}-krediter är slut.',
    'canup.credits.exhaustedRefresh': 'Krediterna förnyas den {resetDate}.',
    'canup.credits.buy': 'Köp {appName}-krediter',
    'canup.subscription.subscribed': 'Du prenumererar på {appName}.',
    'canup.subscription.subscribedToPlan': 'Du prenumererar på {appName} {planName}.',
    'canup.subscription.manage': 'Hantera {appName}-prenumeration',
    'canup.subscription.cancelScheduled': 'Prenumerationen avslutas den {cancelDate}.',
    'canup.subscription.trial': 'Du testar {appName}.',
    'canup.subscription.trialEnds': 'Provperioden avslutas den {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'Det finns ett problem med din {appName}-betalning.',
    'canup.subscription.graceEnds':
      'Uppdatera ditt kort senast {graceEndDate} för att behålla ditt {appName}-abonnemang.',
    'canup.subscription.graceEndsForPlan':
      'Uppdatera ditt kort senast {graceEndDate} för att behålla {appName} {planName}.',
    'canup.subscription.freePlan': 'Du använder {appName}-gratisplanen.',
    'canup.subscription.onPlan': 'Du använder {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Ditt {appName}-abonnemang är pausat.',
    'canup.subscription.unpaidTitle':
      'Ditt {appName}-abonnemang är spärrat eftersom en betalning är försenad.',
    'canup.subscription.subscribe': 'Prenumerera på {appName}',
    'canup.subscription.subscribedAs': 'Prenumererar som {email}.',
    'canup.billing.openFailed': 'Det gick inte att öppna betalsidan. Försök igen.',
    'canup.billing.openInBrowser': 'Öppna appen i en webbläsare för att hantera ditt abonnemang.',
    'canup.action.failed': 'Det gick inte att slutföra åtgärden. Försök igen.',
    'canup.action.offline':
      'Det gick inte att ansluta. Kontrollera din internetanslutning och försök igen.',
  },
  th: {
    'canup.credits.remaining':
      '{interval, select, daily {เครดิต {appName} รายวันเหลือ {remaining} จาก {quota}} weekly {เครดิต {appName} รายสัปดาห์เหลือ {remaining} จาก {quota}} monthly {เครดิต {appName} รายเดือนเหลือ {remaining} จาก {quota}} other {เครดิต {appName} เหลือ {remaining} จาก {quota}}}',
    'canup.credits.exhaustedTitle': 'เครดิต {appName} ของคุณหมดแล้ว',
    'canup.credits.exhaustedRefresh': 'เครดิตจะรีเฟรชในวันที่ {resetDate}',
    'canup.credits.buy': 'ซื้อเครดิต {appName}',
    'canup.subscription.subscribed': 'คุณสมัครสมาชิก {appName} แล้ว',
    'canup.subscription.subscribedToPlan': 'คุณสมัครสมาชิก {appName} {planName} แล้ว',
    'canup.subscription.manage': 'จัดการการสมัครสมาชิก {appName}',
    'canup.subscription.cancelScheduled': 'การสมัครสมาชิกจะสิ้นสุดในวันที่ {cancelDate}',
    'canup.subscription.trial': 'คุณกำลังทดลองใช้ {appName}',
    'canup.subscription.trialEnds': 'การทดลองใช้จะสิ้นสุดในวันที่ {trialEndDate}',
    'canup.subscription.pastDueTitle': 'มีปัญหากับการชำระเงิน {appName} ของคุณ',
    'canup.subscription.graceEnds':
      'อัปเดตบัตรของคุณภายในวันที่ {graceEndDate} เพื่อใช้การสมัครสมาชิก {appName} ต่อ',
    'canup.subscription.graceEndsForPlan':
      'อัปเดตบัตรของคุณภายในวันที่ {graceEndDate} เพื่อใช้ {appName} {planName} ต่อ',
    'canup.subscription.freePlan': 'คุณกำลังใช้แผนฟรีของ {appName}',
    'canup.subscription.onPlan': 'คุณกำลังใช้ {appName} {planName}',
    'canup.subscription.pausedTitle': 'การสมัครสมาชิก {appName} ของคุณถูกหยุดไว้ชั่วคราว',
    'canup.subscription.unpaidTitle':
      'การสมัครสมาชิก {appName} ของคุณถูกระงับเนื่องจากมียอดชำระที่เลยกำหนด',
    'canup.subscription.subscribe': 'สมัครสมาชิก {appName}',
    'canup.subscription.subscribedAs': 'สมัครสมาชิกในชื่อ {email}',
    'canup.billing.openFailed': 'ไม่สามารถเปิดหน้าการชำระเงินได้ โปรดลองอีกครั้ง',
    'canup.billing.openInBrowser': 'เปิดแอปนี้ในเว็บเบราว์เซอร์เพื่อจัดการแพ็กเกจของคุณ',
    'canup.action.failed': 'ไม่สามารถดำเนินการให้เสร็จสิ้นได้ โปรดลองอีกครั้ง',
    'canup.action.offline':
      'ไม่สามารถเชื่อมต่อได้ โปรดตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองอีกครั้ง',
  },
  tr: {
    'canup.credits.remaining':
      '{interval, select, daily {{quota} günlük {appName} kredisinden {remaining} tanesi kaldı} weekly {{quota} haftalık {appName} kredisinden {remaining} tanesi kaldı} monthly {{quota} aylık {appName} kredisinden {remaining} tanesi kaldı} other {{quota} {appName} kredisinden {remaining} tanesi kaldı}}',
    'canup.credits.exhaustedTitle': '{appName} krediniz bitti.',
    'canup.credits.exhaustedRefresh': 'Krediler {resetDate} tarihinde yenilenecek.',
    'canup.credits.buy': '{appName} kredisi satın alın',
    'canup.subscription.subscribed': '{appName} aboneliğiniz var.',
    'canup.subscription.subscribedToPlan': '{appName} {planName} aboneliğiniz var.',
    'canup.subscription.manage': '{appName} aboneliğini yönetin',
    'canup.subscription.cancelScheduled': 'Abonelik {cancelDate} tarihinde sona erecek.',
    'canup.subscription.trial': '{appName} deneme süresindesiniz.',
    'canup.subscription.trialEnds': 'Deneme süresi {trialEndDate} tarihinde sona erecek.',
    'canup.subscription.pastDueTitle': '{appName} ödemenizle ilgili bir sorun var.',
    'canup.subscription.graceEnds':
      '{appName} aboneliğinizi korumak için kartınızı {graceEndDate} tarihine kadar güncelleyin.',
    'canup.subscription.graceEndsForPlan':
      '{appName} {planName} kullanmaya devam etmek için kartınızı {graceEndDate} tarihine kadar güncelleyin.',
    'canup.subscription.freePlan': '{appName} ücretsiz planını kullanıyorsunuz.',
    'canup.subscription.onPlan': '{appName} {planName} kullanıyorsunuz.',
    'canup.subscription.pausedTitle': '{appName} aboneliğiniz duraklatıldı.',
    'canup.subscription.unpaidTitle':
      'Gecikmiş bir ödeme nedeniyle {appName} aboneliğiniz askıya alındı.',
    'canup.subscription.subscribe': '{appName} aboneliği başlatın',
    'canup.subscription.subscribedAs': 'Abonelik hesabı: {email}.',
    'canup.billing.openFailed': 'Ödeme sayfası açılamadı. Lütfen tekrar deneyin.',
    'canup.billing.openInBrowser':
      'Planınızı yönetmek için bu uygulamayı bir web tarayıcısında açın.',
    'canup.action.failed': 'İşlem tamamlanamadı. Lütfen tekrar deneyin.',
    'canup.action.offline':
      'Bağlantı kurulamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
  },
  vi: {
    'canup.credits.remaining':
      '{interval, select, daily {Còn {remaining} trên {quota} tín dụng {appName} hằng ngày} weekly {Còn {remaining} trên {quota} tín dụng {appName} hằng tuần} monthly {Còn {remaining} trên {quota} tín dụng {appName} hằng tháng} other {Còn {remaining} trên {quota} tín dụng {appName}}}',
    'canup.credits.exhaustedTitle': 'Bạn đã hết tín dụng {appName}.',
    'canup.credits.exhaustedRefresh': 'Tín dụng sẽ được làm mới vào {resetDate}.',
    'canup.credits.buy': 'Mua tín dụng {appName}',
    'canup.subscription.subscribed': 'Bạn đã đăng ký gói {appName}.',
    'canup.subscription.subscribedToPlan': 'Bạn đã đăng ký gói {appName} {planName}.',
    'canup.subscription.manage': 'Quản lý gói đăng ký {appName}',
    'canup.subscription.cancelScheduled': 'Gói đăng ký sẽ kết thúc vào {cancelDate}.',
    'canup.subscription.trial': 'Bạn đang dùng thử {appName}.',
    'canup.subscription.trialEnds': 'Thời gian dùng thử sẽ kết thúc vào {trialEndDate}.',
    'canup.subscription.pastDueTitle': 'Có sự cố với khoản thanh toán {appName} của bạn.',
    'canup.subscription.graceEnds':
      'Hãy cập nhật thẻ của bạn chậm nhất vào {graceEndDate} để giữ gói đăng ký {appName}.',
    'canup.subscription.graceEndsForPlan':
      'Hãy cập nhật thẻ của bạn chậm nhất vào {graceEndDate} để tiếp tục dùng {appName} {planName}.',
    'canup.subscription.freePlan': 'Bạn đang dùng gói miễn phí {appName}.',
    'canup.subscription.onPlan': 'Bạn đang dùng {appName} {planName}.',
    'canup.subscription.pausedTitle': 'Gói đăng ký {appName} của bạn đang tạm dừng.',
    'canup.subscription.unpaidTitle':
      'Gói đăng ký {appName} của bạn đang bị tạm ngưng do có khoản thanh toán quá hạn.',
    'canup.subscription.subscribe': 'Đăng ký {appName}',
    'canup.subscription.subscribedAs': 'Đã đăng ký bằng {email}.',
    'canup.billing.openFailed': 'Không thể mở trang thanh toán. Vui lòng thử lại.',
    'canup.billing.openInBrowser': 'Mở ứng dụng này trong trình duyệt web để quản lý gói của bạn.',
    'canup.action.failed': 'Không thể hoàn tất thao tác. Vui lòng thử lại.',
    'canup.action.offline': 'Không thể kết nối. Vui lòng kiểm tra kết nối internet và thử lại.',
  },
};

/**
 * Returns translated messages for the given locale. Returns an empty object for
 * English or unknown locales, causing react-intl to fall back to `defaultMessage`.
 */
export function getTranslations(locale: string): Record<string, string> {
  return translations[locale] ?? {};
}
