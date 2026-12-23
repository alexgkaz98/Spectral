# Spectral

Un joc în browser: un copil merge pe un coridor întunecat, iar în spatele fiecărei uși se află o planetă.

- **Etapa 1 (gata):** coridorul, cele 4 uși și muzica.
- **Etapa 2 (gata):** nivelul de alergare de pe Marte.
- **Etapa 3 (gata):** Saturn și cele trei dificultăți.

## Fișiere

- `index.html` și `style.css`: pagina, butoanele și ecranele
- `js/main.js`: regulile jocului (mers, cameră, uși)
- `js/world.js`: coridorul și ușile
- `js/child.js`: copilul
- `js/runner.js`: motorul de alergare și dificultățile
- `js/mars.js`, `js/saturn.js`: decorul și obstacolele fiecărei planete
- `js/noise.js`: zgomot pentru forme și culori
- `js/cinema.js`: strălucire, raze de soare, culori de film
- `js/fx.js`: praf, scântei, explozii
- `js/planets.js`: planetele, culorile și desenele lor
- `js/audio.js`: muzica și sunetele, generate din cod

Nu are nevoie de instalare sau build. Pentru test local: `npx serve`.
