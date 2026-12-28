# Structural Tools

A static website (HTML, CSS, JavaScript, no build step) with calculators for seismic base shear, columns, beams, slabs, footings, foundations and wind load. The seismic calculator calculates the horizontal base shear coefficient by the Equivalent Static Method. It is based on the "Base Shear Coefficient calculation" Excel sheet and NBC 105:2025 (Seismic Design of Buildings in Nepal).

## Outputs
Z, I, T, Ch(T), C(T), Cs(T), Cd(T1) for ULS and SLS, height exponent k, allowable drift and displacement, base shear V (if W is given) and a design spectrum plot.

## Run locally
On Windows, double-click `start-local.bat`. It installs what it needs the first time, starts the server and opens http://localhost:3000. Close its window to stop the server. It needs [Node.js](https://nodejs.org) 18 or newer.

On any system: `npm install`, then `npm run local`. This server answers only on your own computer; `npm start` also accepts connections from your network.

Without the server, open `index.html` in a browser. Everything works except storing footing projects in the server's `data` folder.

## Publish on GitHub Pages
1. Create a repository and upload all files in this folder (keep the folder structure, including the hidden `.github` and `.nojekyll`).
2. In the repository go to Settings, Pages, and set Source to "GitHub Actions". Pushing to `main` then deploys the site.
   Alternatively set Source to "Deploy from a branch", branch `main`, folder `/ (root)` and delete `.github/workflows/pages.yml`.

## Files
- `index.html`: page markup
- `css/style.css`: styles (light and dark theme)
- `js/data.js`: Annex C zone factors for all 753 local units
- `js/app.js`: seismic calculation, page navigation
- `js/wind-code.js`: IS 875 (Part 3) coefficient tables and wind calculation, checked against the IITK-GSDMA handbook examples by `npm test`
- `js/column.js`, `js/beam.js`, `js/slab.js`, `js/footing.js`, `js/foundation.js`, `js/wind.js`: the other calculators
- `js/buildings.js`: projects. A project is named first, then every check is done inside it. Saving keeps the inputs of all seven calculators together, and opening loads them again. Projects are stored in the browser (`localStorage`), and can be downloaded and added back as files
- `js/forms.js`: names the failing checks under the main result, and keeps the result on screen on phones
- `js/pdf.js`: saves any report sheet as an A4 PDF, using jsPDF (MIT) and Arimo (SIL Open Font License) from `assets/pdf/`
- `server.js`: local web server and storage
- `assets/`: fonts (IBM Plex Sans, SIL Open Font License) and images
- `assets/images/photos/`: calculator photos. All but the footing photo are CC BY 2.0 and must stay credited in `photo-credits.html`

## Differences from the Excel sheet
- Zone factors come from Annex C of NBC 105:2025 (the sheet has about 100 cities with older values).
- Accidental eccentricity is shown as +/-0.05b (Cl. 5.6); the sheet uses 0.1.
- Clause numbers follow the 2025 text.
- K values (1.8, 1.8, 1.8, 0.8) and the Ch(T) equation are taken from the sheet, because they were not readable in the extracted 2025 text. Check them against the printed code. As in the sheet, the descending branch is used up to 6 s.

Calculated results match the Excel sheet to 1e-9 on six test cases. This tool is an aid; verify results before using them in design.
