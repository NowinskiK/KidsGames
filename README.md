# HomeGames: gry do nauki

Dwie gry edukacyjne dla dzieci, jako statyczna strona WWW:

- **Fiszki**: angielskie słowo, dziecko wpisuje polski odpowiednik litera po literze. Tryby: 20 losowych słówek z 300 (najpierw te jeszcze dziś niezaliczone), miesiące (do skutku) i „Moje trudne słowa”.
- **Zgadnij państwo**: państwo zaznaczone na mapie kontynentu, odpowiedź po polsku albo po angielsku. Tryby: wypełnienie, obrys, sam kontur oraz „Moje trudne”.

Gracz loguje się kontem Google. Punkty, wyniki rund i statystyka błędów zapisują się w bazie Supabase, więc są dostępne na każdym urządzeniu. Bez logowania gry też działają, ale wyniki zapisują się wtedy tylko w danej przeglądarce.

## Zawartość

```
index.html            strona startowa: wybór gry, punkty, ostatnie rundy
fiszki/index.html     gra z fiszkami
mapa/index.html       gra z mapą
mapa/countries.json   granice państw (Natural Earth, 1:50m) z nazwami PL/EN
mapa/detail.json      dokładniejsze kształty małych państw (tryb „sam kontur”)
css/home.css          wygląd strony startowej
css/fiszki.css        wygląd fiszek
css/mapa.css          wygląd gry z mapą
css/player-bar.css    pasek gracza (logowanie, punkty), wspólny dla wszystkich stron
privacy.html          Privacy Policy (wymagane przez Google przy publicznym logowaniu)
terms.html            Terms of Service
icons/                ikona strony (karta przeglądarki, ekran główny telefonu)
site.webmanifest      ustawienia „Dodaj do ekranu głównego”
js/config.js          adres i klucz publiczny Supabase  ← do uzupełnienia
js/store.js           logowanie, zapis wyników, pasek gracza
js/version.js         numer wersji na dole strony
version.json          szablon wersji: datę i commit wstawia GitHub Pages przy publikacji
supabase/schema.sql   tabele i reguły dostępu w bazie
```

## Punkty

| Gra | Za co | Punkty |
|---|---|---|
| Fiszki (wszystkie tryby) | poprawnie, bez błędu tego dnia | 10 |
| Fiszki (wszystkie tryby) | poprawnie, po błędzie tego samego dnia | 5 |
| Mapa | poprawna nazwa, bez błędu tego dnia | 10 |
| Mapa | poprawna nazwa z podpowiedzią albo po błędzie tego dnia | 5 |
| Obie gry | słowo lub państwo już tego dnia zaliczone | 0 |
| Mapa | mnożnik trybu: wypełnienie / obrys / sam kontur | ×1 / ×1,5 / ×2 |

Każde słowo i każde państwo daje punkty **raz dziennie** (od północy), niezależnie od trybu i języka. Powtarzać można bez limitu, ale już bez punktów.

W fiszkach po błędzie albo po „Nie wiem” trzeba bezbłędnie przepisać poprawne słowo, zanim przejdzie się dalej. Rozpoczęta runda zapisuje się w przeglądarce, więc odświeżenie strony (F5) albo zmiana trybu jej nie kasuje.

Punkty liczy przeglądarka. Na potrzeby rodziny i znajomych to wystarczy, ale obeznany technicznie gracz mógłby je podrobić.

---

## Uruchomienie krok po kroku

Całość zajmuje ok. 30–45 minut i nic nie kosztuje. Kolejność ma znaczenie, bo kolejne kroki potrzebują adresów z poprzednich.

### 1. GitHub: repozytorium i strona

1. Załóż na GitHubie nowe repozytorium, np. `gry`. Może być publiczne. W kodzie nie ma nic tajnego, a klucz Supabase w `config.js` jest publiczny z założenia.
2. Wgraj do niego wszystkie pliki z tego folderu (przez `git push` albo przyciskiem *Add file → Upload files*).
3. *Settings → Pages → Build and deployment*: Source **Deploy from a branch**, branch **main**, folder **/ (root)**, *Save*.
4. Po minucie lub dwóch strona będzie pod adresem `https://TWOJ-LOGIN.github.io/gry/`. Zanotuj go, dalej nazywam go **ADRES_STRONY**.

Gry działają już teraz, ale bez logowania (tryb gościa).

### 2. Supabase: baza danych

1. Załóż konto na [supabase.com](https://supabase.com) (można zalogować się GitHubem) i utwórz projekt (*New project*). Region: **London (eu-west-2)**. Hasło do bazy zapisz w menedżerze haseł, w grach nie będzie potrzebne.
2. W projekcie: *SQL Editor → New query*, wklej całą zawartość `supabase/schema.sql` i kliknij *Run*. Powinno pojawić się „Success”.
3. Kliknij *Connect* (u góry) albo wejdź w *Project Settings → API Keys* i skopiuj:
   - **Project URL**, np. `https://abcdefgh.supabase.co`,
   - **klucz publiczny**: *publishable key* (`sb_publishable_…`) albo *anon key*.
   **Nie kopiuj** klucza *secret* ani *service_role*.
4. Wpisz oba w `js/config.js` i wgraj plik na GitHuba.

### 3. Google: klient logowania (OAuth)

1. Wejdź na [console.cloud.google.com](https://console.cloud.google.com) i utwórz nowy projekt, np. „Gry do nauki”.
2. *Google Auth Platform → Branding* (dawniej *OAuth consent screen*): nazwa aplikacji, e-mail kontaktowy. *Audience*: **External**.
3. **Kto może się logować** (ekran *Audience*):
   - Zostaw status **Testing** i dodaj w *Test users* adresy Gmail graczy (do 100 osób). Wtedy zalogują się tylko osoby z listy, co jest wygodną kontrolą dostępu dla rodziny i znajomych.
   - Albo kliknij *Publish app*: zaloguje się każdy z kontem Google. Przy samym imieniu i e-mailu Google nie wymaga weryfikacji.
4. *Clients → Create client*, typ **Web application**:
   - *Authorized JavaScript origins*: `https://TWOJ-LOGIN.github.io`
   - *Authorized redirect URIs*: `https://abcdefgh.supabase.co/auth/v1/callback`. To Twój Project URL z dopiskiem `/auth/v1/callback`; dokładny adres pokazuje też Supabase w kroku 4.
5. Skopiuj **Client ID** i **Client secret**.

### 4. Supabase: włączenie logowania Google

1. *Authentication → Sign In / Providers → Google*: włącz, wklej Client ID i Client secret, *Save*.
2. *Authentication → URL Configuration*:
   - **Site URL**: ADRES_STRONY, np. `https://TWOJ-LOGIN.github.io/gry/`
   - **Redirect URLs** → *Add URL*: `https://TWOJ-LOGIN.github.io/gry/**` (z dwiema gwiazdkami na końcu, żeby po zalogowaniu wracać do właściwej gry).

### 5. Sprawdzenie

Otwórz ADRES_STRONY i kliknij **Zaloguj przez Google**. Po powrocie w prawym górnym rogu zobaczysz imię i punkty. Zagraj jedną rundę, a potem otwórz stronę na telefonie i zaloguj się tym samym kontem. Punkty powinny być te same.

Podgląd danych: Supabase → *Table Editor* (tabele `profiles`, `rounds`, `answers`).

---

## Warto wiedzieć

- **Konta dzieci poniżej 13 lat** (Google Family Link) mogą mieć zablokowane logowanie do zewnętrznych stron albo wymagać zgody rodzica.
- **Darmowy plan Supabase** usypia projekt po ok. tygodniu bez żadnego ruchu. Budzi się go jednym kliknięciem w panelu, a dane zostają.
- **Jakie dane są w bazie:** imię i e-mail z konta Google (w module logowania Supabase), wyniki rund i odpowiedzi. Każdy gracz widzi i zapisuje tylko swoje, pilnują tego reguły RLS w `schema.sql`. Usunięcie użytkownika w *Authentication → Users* kasuje też jego wyniki.
- **Imię gracza** bierze się z konta Google (samo imię). Zmienisz je w *Table Editor → profiles → display_name*.
- **Wyniki zdobyte bez logowania** zostają w przeglądarce i nie są przenoszone na konto po zalogowaniu.
- **Test na własnym komputerze:** w folderze uruchom `python3 -m http.server 8000` i otwórz `http://localhost:8000`. Żeby logowanie działało też lokalnie, dodaj w Supabase do *Redirect URLs* adres `http://localhost:8000/**`.
- Biblioteki (d3, topojson-client, supabase-js) są ładowane z CDN jsDelivr w przypiętych wersjach.
