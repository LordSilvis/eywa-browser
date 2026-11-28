// texts with something filled in ("Search with Google", "3 tabs"), per language. the english sentence is
// matched, the part in brackets carried over
type P = [RegExp, string][];
const base = (t: Record<string, string>): P =>
  (
    [
      [/^(\d+) tabs?$/, "tabs"],
      [/^Add to (.+)$/, "addTo"],
      [/^(.+) says$/, "says"],
      [/^Same as Windows \((.+)\)$/, "sameWin"],
      [/^Open (.+)\?$/, "openQ"],
      [/^Always allow for (.+)$/, "always"],
      [/^Search with (.+) or type a web address$/, "searchOr"],
      [/^Search with (.+)…$/, "searchDots"],
      [/^Search with (.+)$/, "searchWith"],
      [/^Search for “(.+)”$/, "searchFor"],
      [/^Translate to (.+)$/, "translate"],
      [/^Continue with (.+)$/, "continueWith"],
      [/^Clear data of (.+)$/, "clearOf"],
      [/^Shields up · (\d+) blocked on this page$/, "shields"],
      [/^Move to (.+)$/, "moveTo"],
      [/^Opening (.+)$/, "opening"],
      [/^Eywa (.+) is ready$/, "ready"],
      [/^Downloading (\d+)%$/, "downloading"],
      [/^Step (\d+) of (\d+)$/, "step"],
      [/^(\d+) min ago$/, "min"],
      [/^(\d+) h ago$/, "h"],
      [/^just now$/, "now"],
      [/^Add “(.+)” to Eywa\?$/, "addExt"],
      [/^(\d+) saved$/, "saved"],
      [/^Remember for (.+)$/, "remember"],
      [/^Never translate (.+)$/, "never"],
      [/^Ask (ChatGPT|Perplexity|Copilot|Le Chat|Gemini|DeepSeek)$/, "ask"],
      [/^Change it later in the site settings of (.+)\.$/, "changeLater"],
      [/^Read and change your data on (.+) and (\d+) other sites$/, "permMany"],
      [/^Only for (.+)$/, "onlyFor"],
      [/^Tor is connecting… (\d+)%$/, "torConn"],
      [/^Eywa was updated to (.+)$/, "updatedTo"],
      [/^Read and change your data on (.+)$/, "permOn"],
      [/^(\d+) on, (\d+) off$/, "onOff"],
      [/^([\d.]+ [KMGT]?B) of ([\d.]+ [KMGT]?B)$/, "bytesOf"],
      [/^(\d+) s left$/, "sLeft"],
      [/^(\d+) min left$/, "minLeft"],
      [/^(\d+) h left$/, "hLeft"],
      [/^Miss (.+)\? Eywa can look and feel like it: its tabs, address bar and colours\.$/, "missX"],
      [/^Make it feel like (.+)$/, "feelLike"],
    ] as [RegExp, string][]
  )
    .filter(([, k]) => t[k])
    .map(([re, k]) => [re, t[k]]);

export const PATTERNS: Record<string, P> = {
  es: base({ missX: "¿Echas de menos $1? Eywa puede verse y sentirse como $1: pestañas, barra de direcciones y colores.", feelLike: "Que se sienta como $1", torConn: "Tor se está conectando… $1 %", updatedTo: "Eywa se actualizó a $1", onlyFor: "Solo para $1", permOn: "Leer y cambiar tus datos en $1", permMany: "Leer y cambiar tus datos en $1 y $2 sitios más", changeLater: "Cámbialo luego en la configuración del sitio de $1.", onOff: "$1 activadas, $2 desactivadas", bytesOf: "$1 de $2", sLeft: "quedan $1 s", minLeft: "quedan $1 min", hLeft: "quedan $1 h", ask: "Preguntar a $1", remember: "Recordar para $1", never: "No traducir nunca $1", tabs: "$1 pestañas", addTo: "Añadir a $1", says: "$1 dice", sameWin: "Igual que Windows ($1)", openQ: "¿Abrir $1?", always: "Permitir siempre en $1", searchOr: "Busca con $1 o escribe una dirección web", searchDots: "Buscar con $1…", searchWith: "Buscar con $1", searchFor: "Buscar «$1»", translate: "Traducir a $1", continueWith: "Continuar con $1", clearOf: "Borrar datos de $1", shields: "Shields activado · $1 bloqueados en esta página", moveTo: "Mover a $1", opening: "Abriendo $1", ready: "Eywa $1 está listo", downloading: "Descargando $1 %", step: "Paso $1 de $2", min: "hace $1 min", h: "hace $1 h", now: "ahora mismo", addExt: "¿Añadir «$1» a Eywa?", saved: "$1 guardadas" }),
  fr: base({ missX: "$1 te manque ? Eywa peut ressembler à $1 : onglets, barre d'adresse et couleurs.", feelLike: "Faire comme $1", torConn: "Tor se connecte… $1 %", updatedTo: "Eywa a été mis à jour en $1", onlyFor: "Seulement pour $1", permOn: "Lire et modifier tes données sur $1", permMany: "Lire et modifier tes données sur $1 et $2 autres sites", changeLater: "Tu pourras le changer dans les paramètres du site de $1.", onOff: "$1 activées, $2 désactivées", bytesOf: "$1 sur $2", sLeft: "encore $1 s", minLeft: "encore $1 min", hLeft: "encore $1 h", ask: "Demander à $1", remember: "Mémoriser pour $1", never: "Ne jamais traduire $1", tabs: "$1 onglets", addTo: "Ajouter à $1", says: "$1 dit", sameWin: "Comme Windows ($1)", openQ: "Ouvrir $1 ?", always: "Toujours autoriser pour $1", searchOr: "Rechercher avec $1 ou saisir une adresse web", searchDots: "Rechercher avec $1…", searchWith: "Rechercher avec $1", searchFor: "Rechercher « $1 »", translate: "Traduire en $1", continueWith: "Continuer avec $1", clearOf: "Effacer les données de $1", shields: "Shields activé · $1 bloqués sur cette page", moveTo: "Déplacer vers $1", opening: "Ouverture de $1", ready: "Eywa $1 est prêt", downloading: "Téléchargement $1 %", step: "Étape $1 sur $2", min: "il y a $1 min", h: "il y a $1 h", now: "à l'instant", addExt: "Ajouter « $1 » à Eywa ?", saved: "$1 enregistrés" }),
  it: base({ missX: "Ti manca $1? Eywa può sembrare e funzionare come $1: schede, barra degli indirizzi e colori.", feelLike: "Rendilo come $1", torConn: "Tor si sta connettendo… $1%", updatedTo: "Eywa è stato aggiornato alla $1", onlyFor: "Solo per $1", permOn: "Leggere e modificare i tuoi dati su $1", permMany: "Leggere e modificare i tuoi dati su $1 e altri $2 siti", changeLater: "Puoi cambiarlo poi nelle impostazioni del sito di $1.", onOff: "$1 attive, $2 disattivate", bytesOf: "$1 di $2", sLeft: "ancora $1 s", minLeft: "ancora $1 min", hLeft: "ancora $1 h", ask: "Chiedi a $1", remember: "Ricorda per $1", never: "Non tradurre mai $1", tabs: "$1 schede", addTo: "Aggiungi a $1", says: "$1 dice", sameWin: "Come Windows ($1)", openQ: "Aprire $1?", always: "Consenti sempre per $1", searchOr: "Cerca con $1 o digita un indirizzo web", searchDots: "Cerca con $1…", searchWith: "Cerca con $1", searchFor: "Cerca «$1»", translate: "Traduci in $1", continueWith: "Continua con $1", clearOf: "Cancella i dati di $1", shields: "Shields attivo · $1 bloccati in questa pagina", moveTo: "Sposta in $1", opening: "Apertura di $1", ready: "Eywa $1 è pronto", downloading: "Download $1 %", step: "Passo $1 di $2", min: "$1 min fa", h: "$1 h fa", now: "proprio ora", addExt: "Aggiungere «$1» a Eywa?", saved: "$1 salvate" }),
  pt: base({ missX: "Sente falta do $1? O Eywa pode ter a cara e o jeito do $1: abas, barra de endereço e cores.", feelLike: "Deixar como o $1", torConn: "O Tor está conectando… $1%", updatedTo: "O Eywa foi atualizado para $1", onlyFor: "Só para $1", permOn: "Ler e alterar seus dados em $1", permMany: "Ler e alterar seus dados em $1 e mais $2 sites", changeLater: "Mude depois nas configurações do site de $1.", onOff: "$1 ligadas, $2 desligadas", bytesOf: "$1 de $2", sLeft: "faltam $1 s", minLeft: "faltam $1 min", hLeft: "faltam $1 h", ask: "Perguntar ao $1", remember: "Lembrar para $1", never: "Nunca traduzir $1", tabs: "$1 abas", addTo: "Adicionar a $1", says: "$1 diz", sameWin: "Igual ao Windows ($1)", openQ: "Abrir $1?", always: "Sempre permitir para $1", searchOr: "Pesquise com $1 ou digite um endereço da web", searchDots: "Pesquisar com $1…", searchWith: "Pesquisar com $1", searchFor: "Pesquisar “$1”", translate: "Traduzir para $1", continueWith: "Continuar com $1", clearOf: "Limpar dados de $1", shields: "Shields ligado · $1 bloqueados nesta página", moveTo: "Mover para $1", opening: "Abrindo $1", ready: "Eywa $1 está pronto", downloading: "Baixando $1 %", step: "Passo $1 de $2", min: "há $1 min", h: "há $1 h", now: "agora mesmo", addExt: "Adicionar “$1” ao Eywa?", saved: "$1 salvas" }),
  pl: base({ missX: "Brakuje ci $1? Eywa może wyglądać i działać jak $1: karty, pasek adresu i kolory.", feelLike: "Zrób jak w $1", torConn: "Tor łączy się… $1%", updatedTo: "Eywa zaktualizowano do $1", onlyFor: "Tylko dla $1", permOn: "Odczytywać i zmieniać twoje dane na $1", permMany: "Odczytywać i zmieniać twoje dane na $1 i $2 innych stronach", changeLater: "Zmienisz to później w ustawieniach strony $1.", onOff: "Włączone: $1, wyłączone: $2", bytesOf: "$1 z $2", sLeft: "zostało $1 s", minLeft: "zostało $1 min", hLeft: "zostało $1 godz.", ask: "Zapytaj $1", remember: "Zapamiętaj dla $1", never: "Nigdy nie tłumacz: $1", tabs: "Karty: $1", addTo: "Dodaj do: $1", says: "$1 mówi", sameWin: "Jak w Windows ($1)", openQ: "Otworzyć $1?", always: "Zawsze zezwalaj dla $1", searchOr: "Szukaj w $1 lub wpisz adres strony", searchDots: "Szukaj w $1…", searchWith: "Szukaj w $1", searchFor: "Szukaj „$1”", translate: "Przetłumacz na: $1", continueWith: "Kontynuuj z $1", clearOf: "Wyczyść dane $1", shields: "Shields włączone · zablokowano $1 na tej stronie", moveTo: "Przenieś do: $1", opening: "Otwieranie $1", ready: "Eywa $1 jest gotowa", downloading: "Pobieranie $1 %", step: "Krok $1 z $2", min: "$1 min temu", h: "$1 godz. temu", now: "przed chwilą", addExt: "Dodać „$1” do Eywa?", saved: "Zapisane: $1" }),
  tr: base({ missX: "$1'i özledin mi? Eywa onun gibi görünüp hissettirebilir: sekmeler, adres çubuğu ve renkler.", feelLike: "$1 gibi yap", torConn: "Tor bağlanıyor… %$1", updatedTo: "Eywa $1 sürümüne güncellendi", onlyFor: "Sadece $1 için", permOn: "$1 üzerindeki verilerini okuyup değiştirmek", permMany: "$1 ve $2 başka sitedeki verilerini okuyup değiştirmek", changeLater: "Bunu daha sonra $1 site ayarlarından değiştirebilirsin.", onOff: "$1 açık, $2 kapalı", bytesOf: "$1 / $2", sLeft: "$1 sn kaldı", minLeft: "$1 dk kaldı", hLeft: "$1 sa kaldı", ask: "$1'e sor", remember: "$1 için hatırla", never: "$1 asla çevrilmesin", tabs: "$1 sekme", addTo: "$1 grubuna ekle", says: "$1 diyor ki", sameWin: "Windows ile aynı ($1)", openQ: "$1 açılsın mı?", always: "$1 için her zaman izin ver", searchOr: "$1 ile ara ya da bir web adresi yaz", searchDots: "$1 ile ara…", searchWith: "$1 ile ara", searchFor: "“$1” için ara", translate: "Şu dile çevir: $1", continueWith: "$1 ile devam et", clearOf: "$1 verilerini temizle", shields: "Shields açık · bu sayfada $1 engellendi", moveTo: "Şuraya taşı: $1", opening: "$1 açılıyor", ready: "Eywa $1 hazır", downloading: "İndiriliyor %$1", step: "Adım $1 / $2", min: "$1 dk önce", h: "$1 sa önce", now: "az önce", addExt: "“$1” Eywa'ya eklensin mi?", saved: "$1 kayıtlı" }),
};
