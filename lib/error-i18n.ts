// Server errors are English; this shows them in the user's language. Unknown messages stay as they are.
const FR_AR: Record<string, [string, string]> = {
  "Text cannot contain phone numbers, links, e-mails, wallet addresses or social accounts": ["Le texte ne peut pas contenir de numéro, lien, e-mail, adresse de portefeuille ou compte de réseau social.", "لا يمكن أن يحتوي النص على أرقام هاتف أو روابط أو بريد إلكتروني أو عناوين محافظ أو حسابات تواصل."],
  "Text cannot ask for payment or contact outside the app": ["Le texte ne peut pas demander un paiement ou un contact en dehors de l'application.", "لا يمكن أن يطلب النص دفعًا أو تواصلًا خارج التطبيق."],
  "Text contains words that are not allowed": ["Le texte contient des mots non autorisés.", "يحتوي النص على كلمات غير مسموحة."],
  "Professional not found": ["Professionnel introuvable.", "المهني غير موجود."],
  "Create your profile first": ["Créez d'abord votre fiche.", "أنشئ بطاقتك أولًا."],
  "Too many services": ["Trop de prestations (10 au maximum).", "عدد الخدمات كبير جدًا (10 كحد أقصى)."],
  "Price too high": ["Prix trop élevé.", "السعر مرتفع جدًا."],
  "This request was already answered": ["Cette demande a déjà reçu une réponse.", "تم الرد على هذا الطلب مسبقًا."],
  "Request not found": ["Demande introuvable.", "الطلب غير موجود."],
  "You cannot send a request to yourself": ["Vous ne pouvez pas vous envoyer une demande.", "لا يمكنك إرسال طلب إلى نفسك."],
  "You already have a pending request with this professional": ["Vous avez déjà une demande en attente avec ce professionnel.", "لديك طلب قيد الانتظار مع هذا المهني."],
  "Daily limit of requests reached": ["Limite quotidienne de demandes atteinte.", "تم بلوغ الحد اليومي للطلبات."],
  "This professional has too many pending requests": ["Ce professionnel a trop de demandes en attente.", "لدى هذا المهني طلبات كثيرة قيد الانتظار."],
  "You cannot report yourself": ["Vous ne pouvez pas vous signaler vous-même.", "لا يمكنك الإبلاغ عن نفسك."],
  "No photo to report": ["Aucune photo à signaler.", "لا توجد صورة للإبلاغ عنها."],
  "Daily limit of reports reached": ["Limite quotidienne de signalements atteinte.", "تم بلوغ الحد اليومي للبلاغات."],
  "Notice already sent in the last 12 hours": ["Avis déjà envoyé au cours des 12 dernières heures", "تم إرسال الإشعار خلال الـ12 ساعة الماضية"],
  "Meeting not found": ["Assemblée introuvable", "الاجتماع غير موجود"],
  "Too many agenda points": ["Trop de points à l'ordre du jour", "نقاط جدول الأعمال كثيرة جدًا"],
  "Minutes are too long": ["Le procès-verbal est trop long", "المحضر طويل جدًا"],
  "Limit reached for this residence": ["Limite atteinte pour cette résidence", "تم بلوغ الحد الأقصى لهذه الإقامة"],
  "Supplier not found": ["Prestataire introuvable", "مزوّد الخدمة غير موجود"],
  "Hand over or delete your residences first": ["Réglez d'abord vos résidences (transmettre ou supprimer)", "سوّوا إقاماتكم أولًا (تسليم أو حذف)"],
  "Type your username to confirm deletion": ["Tapez votre nom d'utilisateur pour confirmer la suppression", "اكتبوا اسم المستخدم لتأكيد الحذف"],
  "Administrator accounts cannot be deleted here": ["Les comptes administrateur ne peuvent pas être supprimés ici", "لا يمكن حذف حسابات المشرفين من هنا"],
  "Read-only access: board members can only consult": ["Accès en lecture seule : les membres du bureau peuvent seulement consulter", "وصول للقراءة فقط: يمكن لأعضاء المكتب الاطلاع فقط"],
  "Reserved for the president and the treasurer": ["Réservé au président et au trésorier", "مخصص للرئيس وأمين المال"],
  "Reserved for the president": ["Réservé au président", "مخصص للرئيس"],
  "At least one president is required": ["Il faut au moins un président", "يجب وجود رئيس واحد على الأقل"],
  "Payment reminder": ["Rappel de paiement", "تذكير بالدفع"],
  "Invalid min_days: integer 0..3650": ["Retard minimum invalide (0 à 3650 jours)", "أدنى تأخير غير صالح (0 إلى 3650 يوما)"],
  "Too many lots selected": ["Trop de lots sélectionnés", "عدد الوحدات المحددة كبير جدا"],
  "Rent already recorded for this period": ["Loyer déjà encaissé pour cette période, ou lot sans loyer", "تم تسجيل الكراء لهذه الفترة بالفعل أو لا كراء للوحدة"],
  "Invalid period (YYYY-MM)": ["Période invalide (AAAA-MM)", "فترة غير صالحة (YYYY-MM)"],
  "Between 1 and 200 lots are required": ["Entre 1 et 200 lots sont requis", "مطلوب بين 1 و200 وحدة"],
  "A lot of this building has invoices and cannot be deleted": ["Un lot de cet immeuble a des factures : suppression impossible", "يوجد فواتير لإحدى وحدات هذه العمارة: لا يمكن الحذف"],
  "Between 1 and 200 updates are required": ["Entre 1 et 200 modifications sont requises", "مطلوب بين 1 و200 تعديل"],
  "Building names must be different": ["Les noms d'immeubles doivent être différents", "يجب أن تكون أسماء العمارات مختلفة"],
  "Building not found": ["Immeuble introuvable", "العمارة غير موجودة"],
  "Duplicate lot in updates": ["Lot en double dans les modifications", "وحدة مكررة في التعديلات"],
  "Invalid building": ["Immeuble invalide", "عمارة غير صالحة"],
  "Invalid lot": ["Lot invalide", "وحدة غير صالحة"],
  "No billed lots": ["Aucun lot facturable", "لا توجد وحدات قابلة للفوترة"],
  "Nothing to generate": ["Rien à générer : vérifiez les étages et le nombre de lots", "لا شيء للإنشاء: تحقق من الطوابق وعدد الوحدات"],
  "This building already exists": ["Cet immeuble existe déjà", "هذه العمارة موجودة بالفعل"],
  "This building still has lots": ["Cet immeuble contient encore des lots", "لا تزال هذه العمارة تحتوي على وحدات"],
  "Invalid referral code": ["Code de parrainage invalide.", "رمز الدعوة غير صالح."],
  "You cannot use your own referral code": ["Vous ne pouvez pas utiliser votre propre code.", "لا يمكنك استعمال رمز الدعوة الخاص بك."],
  "You already used a referral code": ["Vous avez déjà utilisé un code de parrainage.", "لقد استعملت رمز دعوة من قبل."],
  "Referral codes are only for new accounts": ["Les codes de parrainage sont réservés aux nouveaux comptes.", "رموز الدعوة مخصصة للحسابات الجديدة فقط."],
  "Expiry not found": ["Échéance introuvable.", "الموعد غير موجود."],
  "A receipt was issued for this payment: it cannot be deleted": ["Une quittance a été émise pour ce paiement : il ne peut pas être supprimé.", "صدر إيصال لهذه الدفعة: لا يمكن حذفها."],
  "Add units before issuing a charge call": ["Ajoutez des lots avant d'émettre un appel de charges.", "أضف وحدات قبل إصدار طلب الأعباء."],
  "Amount exceeds the remaining balance": ["Le montant dépasse le solde restant.", "المبلغ يتجاوز الرصيد المتبقي."],
  "Amount exceeds what is still due for this month": ["Le montant dépasse ce qui reste dû pour ce mois.", "المبلغ يتجاوز المتبقي المستحق لهذا الشهر."],
  "At least one manager is required": ["Au moins un gestionnaire est requis.", "يلزم مدير واحد على الأقل."],
  "Charge call not found": ["Appel de charges introuvable.", "طلب الأعباء غير موجود."],
  "Could not issue the receipt": ["Impossible d'émettre la quittance.", "تعذر إصدار الإيصال."],
  "Could not reach Pi Network": ["Impossible de joindre Pi Network. Réessayez.", "تعذر الاتصال بشبكة Pi. حاول مجددًا."],
  "Daily limit reached. Try again tomorrow.": ["Limite quotidienne atteinte. Réessayez demain.", "تم بلوغ الحد اليومي. حاول غدًا."],
  "Delete or end its leases first": ["Supprimez ou terminez d'abord ses baux.", "احذف عقود الإيجار أو أنهِها أولًا."],
  "File content does not match its type": ["Le contenu du fichier ne correspond pas à son type.", "محتوى الملف لا يطابق نوعه."],
  "File is incomplete": ["Le fichier est incomplet.", "الملف غير مكتمل."],
  "File not found": ["Fichier introuvable.", "الملف غير موجود."],
  "File too large (max 4 MB)": ["Fichier trop volumineux (4 Mo max).", "الملف كبير جدًا (4 ميغابايت كحد أقصى)."],
  "File type not allowed (JPEG, PNG, WebP or PDF)": ["Type de fichier non autorisé (JPEG, PNG, WebP ou PDF).", "نوع الملف غير مسموح (JPEG أو PNG أو WebP أو PDF)."],
  "Incident not found": ["Incident introuvable.", "الحادثة غير موجودة."],
  "Invalid Pi session. Please sign in again.": ["Session Pi invalide. Reconnectez-vous.", "جلسة Pi غير صالحة. سجّل الدخول مجددًا."],
  "Invalid or expired Pi session. Please sign in again.": ["Session Pi invalide ou expirée. Reconnectez-vous.", "جلسة Pi غير صالحة أو منتهية. سجّل الدخول مجددًا."],
  "Invalid action": ["Action invalide.", "إجراء غير صالح."],
  "Invalid amount for this service": ["Montant invalide pour ce service.", "مبلغ غير صالح لهذه الخدمة."],
  "Invalid currency (MAD, EUR or USD)": ["Devise invalide (MAD, EUR ou USD).", "عملة غير صالحة (MAD أو EUR أو USD)."],
  "Invalid email": ["Adresse e-mail invalide.", "بريد إلكتروني غير صالح."],
  "Invalid end_date: before start": ["Date de fin invalide : elle précède le début.", "تاريخ النهاية غير صالح: قبل البداية."],
  "Invalid file data": ["Données de fichier invalides.", "بيانات الملف غير صالحة."],
  "Invalid file: upload it first": ["Fichier invalide : envoyez-le d'abord.", "ملف غير صالح: ارفعه أولًا."],
  "Invalid location": ["Position invalide.", "موقع غير صالح."],
  "Invalid name": ["Nom invalide.", "اسم غير صالح."],
  "Invalid owner": ["Propriétaire invalide.", "مالك غير صالح."],
  "Invalid part": ["Partie d'envoi invalide.", "جزء الرفع غير صالح."],
  "Invalid payment id": ["Identifiant de paiement invalide.", "معرّف الدفع غير صالح."],
  "Invalid period": ["Période invalide.", "فترة غير صالحة."],
  "Invalid period: outside the lease": ["Période invalide : en dehors du bail.", "فترة غير صالحة: خارج مدة العقد."],
  "Invalid phone": ["Numéro de téléphone invalide.", "رقم هاتف غير صالح."],
  "Invalid pi_username": ["Nom d'utilisateur Pi invalide.", "اسم مستخدم Pi غير صالح."],
  "Invalid transaction id": ["Identifiant de transaction invalide.", "معرّف المعاملة غير صالح."],
  "Invalid unit": ["Lot invalide.", "وحدة غير صالحة."],
  "Invalid upload": ["Envoi invalide.", "رفع غير صالح."],
  "Invoice not found": ["Facture introuvable.", "الفاتورة غير موجودة."],
  "Item not found": ["Élément introuvable.", "العنصر غير موجود."],
  "Lease not found": ["Bail introuvable.", "العقد غير موجود."],
  "Link not found or expired": ["Lien introuvable ou expiré.", "الرابط غير موجود أو منتهي."],
  "Manager access required": ["Accès réservé au gestionnaire.", "الوصول مخصص للمدير."],
  "Media not found": ["Photo ou vidéo introuvable.", "الصورة أو الفيديو غير موجود."],
  "Member limit reached": ["Limite de membres atteinte.", "تم بلوغ حد الأعضاء."],
  "Member not found": ["Membre introuvable.", "العضو غير موجود."],
  "Missing access token": ["Connexion requise. Reconnectez-vous.", "تسجيل الدخول مطلوب. سجّل الدخول مجددًا."],
  "No completed Pi payment found for this receipt": ["Aucun paiement Pi terminé trouvé pour cette quittance.", "لم يُعثر على دفعة Pi مكتملة لهذا الإيصال."],
  "No completed Pi payment found for this residence": ["Aucun paiement Pi terminé trouvé pour cette résidence.", "لم يُعثر على دفعة Pi مكتملة لهذه الإقامة."],
  "No receipt yet": ["Aucune quittance pour l'instant.", "لا يوجد إيصال بعد."],
  "Not allowed": ["Action non autorisée.", "غير مسموح."],
  "Not found": ["Introuvable.", "غير موجود."],
  "Nothing to update": ["Rien à modifier.", "لا شيء للتعديل."],
  "Nothing uploaded": ["Rien n'a été envoyé.", "لم يتم رفع شيء."],
  "Only photos and videos can be attached": ["Seules les photos et vidéos peuvent être jointes.", "يمكن إرفاق الصور والفيديوهات فقط."],
  "Only the ticket owner can reopen it": ["Seul l'auteur du ticket peut le rouvrir.", "صاحب التذكرة فقط يمكنه إعادة فتحها."],
  "Part too large": ["Partie d'envoi trop volumineuse.", "جزء الرفع كبير جدًا."],
  "Payment not found": ["Paiement introuvable.", "الدفعة غير موجودة."],
  "Payment required": ["Paiement requis.", "الدفع مطلوب."],
  "Payment was cancelled": ["Le paiement a été annulé.", "أُلغيت الدفعة."],
  "Payment was not approved": ["Le paiement n'a pas été approuvé.", "لم تتم الموافقة على الدفعة."],
  "Payment was not recorded (balance changed). Refresh and retry.": ["Paiement non enregistré (le solde a changé). Actualisez et réessayez.", "لم تُسجَّل الدفعة (تغيّر الرصيد). حدّث وأعد المحاولة."],
  "Payments exist: void them before cancelling this call": ["Des paiements existent : annulez-les avant d'annuler cet appel.", "توجد دفعات: ألغِها قبل إلغاء هذا الطلب."],
  "Place not found": ["Lieu introuvable.", "المكان غير موجود."],
  "Property not found": ["Bien introuvable.", "العقار غير موجود."],
  "Expense not found": ["Dépense introuvable.", "المصروف غير موجود."],
  "Residence limit reached": ["Limite de résidences atteinte.", "تم بلوغ حد الإقامات."],
  "Residence not found": ["Résidence introuvable.", "الإقامة غير موجودة."],
  "Subscription required: subscribe to Rentals to make changes": ["Abonnement requis : abonnez-vous à Locations pour effectuer des modifications.", "الاشتراك مطلوب: اشترك في الكراء لإجراء التعديلات."],
  "Plan limit reached: upgrade your Rentals plan to add more properties": ["Limite de votre formule atteinte : passez à une formule supérieure pour ajouter des biens.", "تم بلوغ حد باقتك: انتقل إلى باقة أعلى لإضافة عقارات."],
  "Plan limit reached: upgrade your Syndic plan to add more lots": ["Limite de votre formule atteinte : passez à une formule supérieure pour ajouter des lots.", "تم بلوغ حد باقتك: انتقل إلى باقة أعلى لإضافة وحدات."],
  "Plan limit reached: finish a file before adding another": ["Limite de votre formule atteinte : terminez un dossier avant d'en ajouter un autre.", "تم بلوغ حد باقتك: أنهِ ملفا قبل إضافة آخر."],
  "This payment does not cover your current usage: choose a higher plan": ["Ce paiement ne couvre pas votre usage actuel : choisissez une formule supérieure.", "هذه الدفعة لا تغطي استعمالك الحالي: اختر باقة أعلى."],
  "This payment does not cover the number of lots: choose a higher plan": ["Ce paiement ne couvre pas le nombre de lots : choisissez une formule supérieure.", "هذه الدفعة لا تغطي عدد الوحدات: اختر باقة أعلى."],
  "No completed Pi payment found for this plan": ["Aucun paiement Pi terminé trouvé pour cette formule.", "لم يتم العثور على دفعة Pi مكتملة لهذه الباقة."],
  "This payment was already applied": ["Ce paiement a déjà été appliqué.", "تم تطبيق هذه الدفعة من قبل."],
  "Invalid plan": ["Formule invalide.", "باقة غير صالحة."],
  "Subscription required: renew this residence to make changes": ["Abonnement requis : renouvelez cette résidence pour effectuer des modifications.", "الاشتراك مطلوب: جدّد هذه الإقامة لإجراء تعديلات."],
  "The currency cannot be changed once charges or expenses exist": ["La devise ne peut plus être modifiée une fois des charges ou dépenses créées.", "لا يمكن تغيير العملة بعد إنشاء أعباء أو مصاريف."],
  "This Pi payment was already used": ["Ce paiement Pi a déjà été utilisé.", "تم استخدام دفعة Pi هذه من قبل."],
  "This Pi username is already a member": ["Ce nom d'utilisateur Pi est déjà membre.", "اسم مستخدم Pi هذا عضو بالفعل."],
  "This file is already attached": ["Ce fichier est déjà joint.", "هذا الملف مرفق بالفعل."],
  "This invoice is already settled or cancelled": ["Cette facture est déjà réglée ou annulée.", "هذه الفاتورة مسددة أو ملغاة بالفعل."],
  "This lease has recorded payments: end it instead of deleting it": ["Ce bail a des paiements enregistrés : terminez-le au lieu de le supprimer.", "لهذا العقد دفعات مسجلة: أنهِه بدل حذفه."],
  "This month is already fully paid": ["Ce mois est déjà entièrement payé.", "هذا الشهر مدفوع بالكامل."],
  "This payment does not belong to you": ["Ce paiement ne vous appartient pas.", "هذه الدفعة ليست لك."],
  "This payment was already applied": ["Ce paiement a déjà été appliqué.", "تم تطبيق هذه الدفعة من قبل."],
  "This place is already listed": ["Ce lieu est déjà dans la liste.", "هذا المكان مدرج بالفعل."],
  "This ticket is closed": ["Ce ticket est fermé.", "هذه التذكرة مغلقة."],
  "This unit has invoices and cannot be deleted": ["Ce lot a des factures et ne peut pas être supprimé.", "لهذه الوحدة فواتير ولا يمكن حذفها."],
  "This unit number already exists": ["Ce numéro de lot existe déjà.", "رقم الوحدة موجود بالفعل."],
  "Ticket not found": ["Ticket introuvable.", "التذكرة غير موجودة."],
  "Too many active links. Wait a few minutes.": ["Trop de liens actifs. Patientez quelques minutes.", "روابط نشطة كثيرة. انتظر بضع دقائق."],
  "Transaction id does not match": ["L'identifiant de transaction ne correspond pas.", "معرّف المعاملة غير مطابق."],
  "Type the residence name to confirm deletion": ["Saisissez le nom de la résidence pour confirmer la suppression.", "اكتب اسم الإقامة لتأكيد الحذف."],
  "Unexpected response from Pi Network": ["Réponse inattendue de Pi Network. Réessayez.", "رد غير متوقع من شبكة Pi. حاول مجددًا."],
  "Unit limit reached": ["Limite de lots atteinte.", "تم بلوغ حد الوحدات."],
  "Unknown service": ["Service inconnu.", "خدمة غير معروفة."],
  "Upload incomplete": ["Envoi incomplet. Réessayez.", "الرفع غير مكتمل. حاول مجددًا."],
  "Video too large (max 15 MB)": ["Vidéo trop lourde (15 Mo max).", "الفيديو كبير جدًا (15 ميغابايت كحد أقصى)."],
  "Video type not allowed (MP4, WebM or MOV)": ["Type de vidéo non autorisé (MP4, WebM ou MOV).", "نوع الفيديو غير مسموح (MP4 أو WebM أو MOV)."],
  "You cannot vote on your own place": ["Vous ne pouvez pas voter pour votre propre lieu.", "لا يمكنك التصويت على مكانك."],
  "The rent cannot be changed once payments are recorded: end this lease and create a new one": ["Le loyer ne peut plus être modifié une fois des paiements enregistrés : terminez ce bail et créez-en un nouveau.", "لا يمكن تعديل الإيجار بعد تسجيل دفعات: أنهِ هذا العقد وأنشئ عقدًا جديدًا."],
  "No completed Pi payment found for this letter": ["Aucun paiement Pi terminé trouvé pour cette lettre.", "لم يتم العثور على دفعة Pi مكتملة لهذه الرسالة."],
  "Could not register the letter": ["Impossible d'enregistrer la lettre.", "تعذر تسجيل الرسالة."],
  "Internal server error": ["Erreur du serveur. Réessayez dans un instant.", "خطأ في الخادم. حاول بعد قليل."],
  "Server is not configured yet. Please try again later.": ["Le serveur n'est pas encore configuré. Réessayez plus tard.", "الخادم غير مهيأ بعد. حاول لاحقًا."],
}

const PATTERNS: Array<[RegExp, (m: RegExpExecArray, lang: "fr" | "ar") => string]> = [
  [/^(\d+) overdue invoice\(s\): (.+)$/, (m, l) => (l === "fr" ? `${m[1]} facture(s) en retard : ${m[2]}` : `${m[1]} فاتورة متأخرة: ${m[2]}`)],
  [/^Between 1 and (\d+) buildings are required$/, (m, l) => (l === "fr" ? `Entre 1 et ${m[1]} immeubles sont requis` : `مطلوب بين 1 و${m[1]} عمارة`)],
  [/^At most (\d+) lots per generation$/, (m, l) => (l === "fr" ? `Maximum ${m[1]} lots par génération` : `الحد الأقصى ${m[1]} وحدة في كل عملية`)],
  [/^Lot number too long: (.+)$/, (m, l) => (l === "fr" ? `Numéro de lot trop long (20 caractères max) : ${m[1]}` : `رقم الوحدة طويل جدا (20 حرفا كحد أقصى): ${m[1]}`)],
  [/^Duplicate lot numbers: (.+)$/, (m, l) => (l === "fr" ? `Numéros de lots déjà utilisés : ${m[1]}` : `أرقام وحدات مستعملة بالفعل: ${m[1]}`)],
  [/^(\d+) lots have no surface yet$/, (m, l) => (l === "fr" ? `${m[1]} lots n'ont pas encore de surface` : `${m[1]} وحدة بدون مساحة بعد`)],
  [/^Free limit reached \((\d+) active files\): subscribe to add more$/, (m, l) => (l === "fr" ? `Limite gratuite atteinte (${m[1]} dossiers actifs) : abonnez-vous pour en ajouter.` : `تم بلوغ الحد المجاني (${m[1]} ملفات نشطة): اشترك لإضافة المزيد.`)],
  [/^Storage quota reached \((\d+) MB\)(: subscribe to Extra storage for more)?$/, (m, l) => (l === "fr" ? `Espace de stockage plein (${m[1]} Mo).${m[2] ? " Abonnez-vous à « Stockage + » pour plus d'espace." : ""}` : `امتلأت مساحة التخزين (${m[1]} ميغابايت).${m[2] ? " اشترك في «تخزين إضافي» للمزيد." : ""}`)],
  [/^At most (\d+) (items|photos per item)$/, (m, l) => (l === "fr" ? `Maximum ${m[1]} ${m[2] === "items" ? "éléments" : "photos par élément"}.` : `الحد الأقصى ${m[1]} ${m[2] === "items" ? "عنصرا" : "صور لكل عنصر"}.`)],
  [/^Limit of (\d+) inspections reached$/, (m, l) => (l === "fr" ? `Limite atteinte : ${m[1]} états des lieux par bail.` : `تم بلوغ الحد: ${m[1]} معاينات لكل عقد.`)],
  [/^Limit of (\d+) (.+) reached$/, (m, l) => (l === "fr" ? `Limite atteinte : ${m[1]} maximum.` : `تم بلوغ الحد الأقصى: ${m[1]}.`)],
  [/^You already have (\d+) open tickets\. Close one first\.$/, (m, l) => (l === "fr" ? `Vous avez déjà ${m[1]} tickets ouverts. Fermez-en un d'abord.` : `لديك ${m[1]} تذاكر مفتوحة. أغلق واحدة أولًا.`)],
  [/^Between 1 and (\d+) charge lines are required$/, (m, l) => (l === "fr" ? `Entre 1 et ${m[1]} lignes de charges sont requises.` : `مطلوب من 1 إلى ${m[1]} بنود أعباء.`)],
  [/^Invalid ([\w ]+?)(?:: .*)?$/, (m, l) => (l === "fr" ? `Valeur invalide : ${m[1]}.` : `قيمة غير صالحة: ${m[1]}.`)],
  [/^Request failed \((\d+)\)$/, (m, l) => (l === "fr" ? `La requête a échoué (${m[1]}). Vérifiez votre connexion.` : `فشل الطلب (${m[1]}). تحقق من اتصالك.`)],
  [/^Pi API error/, (_m, l) => (l === "fr" ? "Erreur de Pi Network. Réessayez." : "خطأ من شبكة Pi. حاول مجددًا.")],
]

function currentLang(): "en" | "fr" | "ar" {
  try {
    const saved = localStorage.getItem("eservices_lang")
    if (saved === "fr" || saved === "ar" || saved === "en") return saved
  } catch {}
  const nav = (typeof navigator !== "undefined" ? navigator.language : "en").toLowerCase()
  return nav.startsWith("fr") ? "fr" : nav.startsWith("ar") ? "ar" : "en"
}

export function localizeError(message: string, lang: "en" | "fr" | "ar" = currentLang()): string {
  if (lang === "en") return message
  const idx = lang === "fr" ? 0 : 1
  const hit = FR_AR[message]
  if (hit) return hit[idx]
  for (const [re, fn] of PATTERNS) {
    const m = re.exec(message)
    if (m) return fn(m, lang)
  }
  return message
}
export const KNOWN_ERRORS = Object.keys(FR_AR)

const NOTICE_TITLES: Record<string, [string, string]> = {
  "New request received": ["Nouvelle demande reçue", "تم استلام طلب جديد"],
  "Your request was accepted": ["Votre demande a été acceptée", "تم قبول طلبك"],
  "Your request was declined": ["Votre demande a été refusée", "تم رفض طلبك"],
  "Your profile was hidden after several reports": ["Votre fiche a été masquée après plusieurs signalements", "تم إخفاء بطاقتك بعد عدة بلاغات"],
  "Your photo was hidden after several reports": ["Votre photo a été masquée après plusieurs signalements", "تم إخفاء صورتك بعد عدة بلاغات"],
  "New message from your tenant": ["Nouveau message de votre locataire", "رسالة جديدة من مستأجرك"],
  "Your referral subscribed: 1 free month": ["Votre filleul s'est abonné : 1 mois offert", "اشترك مَن دعوته: شهر مجاني"],
  "A friend joined with your referral code": ["Un ami a rejoint avec votre code de parrainage", "انضم صديق بواسطة رمز الدعوة الخاص بك"],
  "Rent overdue": ["Loyer en retard", "إيجار متأخر"],
  "Added to a residence": ["Vous avez été ajouté à une résidence", "تمت إضافتك إلى إقامة"],
  "New charge call": ["Nouvel appel de charges", "نداء جديد لأداء التكاليف"],
  "Payment recorded": ["Paiement enregistré", "تم تسجيل دفعة"],
  "New document": ["Nouveau document", "وثيقة جديدة"],
  "New incident reported": ["Nouvel incident signalé", "تم التبليغ عن حادث جديد"],
  "Incident updated": ["Incident mis à jour", "تم تحديث الحادث"],
  "Meeting scheduled": ["Réunion programmée", "تمت برمجة اجتماع"],
  "New support ticket": ["Nouveau ticket support", "تذكرة دعم جديدة"],
  "Reply to your support ticket": ["Réponse à votre ticket support", "رد على تذكرة الدعم الخاصة بك"],
  "New reply on a ticket": ["Nouvelle réponse sur un ticket", "رد جديد على تذكرة"],
  "Your support ticket was closed": ["Votre ticket support a été clôturé", "تم إغلاق تذكرة الدعم الخاصة بك"],
}
// Notifications are stored in English by the server; they are translated when displayed.
export function localizeNotification(title: string, body: string | null, lang: "en" | "fr" | "ar" = currentLang()): { title: string; body: string | null } {
  if (lang === "en") return { title, body }
  const i = lang === "fr" ? 0 : 1
  const tt = NOTICE_TITLES[title]?.[i] ?? title
  let b = body
  const BODIES: Record<string, [string, string]> = {
    "Contact support if you think this is a mistake.": ["Contactez le support si vous pensez à une erreur.", "تواصل مع الدعم إن كنت تعتقد أن ذلك خطأ."],
    "Upload another photo to show it again.": ["Ajoutez une autre photo pour l'afficher de nouveau.", "أضف صورة أخرى لإظهارها من جديد."],
  }
  if (b && BODIES[b]) return { title: tt, body: BODIES[b][i] }
  if (b) {
    let m = /^(.*): (\d+) month\(s\) late, (.+)$/.exec(b)
    if (m) b = lang === "fr" ? `${m[1]} : ${m[2]} mois de retard, ${m[3]}` : `${m[1]}: ${m[2]} أشهر تأخير، ${m[3]}`
    else if ((m = /^(.*) - due (.+)$/.exec(b))) b = lang === "fr" ? `${m[1]} - échéance ${m[2]}` : `${m[1]} - الاستحقاق ${m[2]}`
    else if ((m = /^(.*) - receipt (.+)$/.exec(b))) b = lang === "fr" ? `${m[1]} - reçu ${m[2]}` : `${m[1]} - الإيصال ${m[2]}`
  }
  return { title: tt, body: b }
}
