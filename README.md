# NBC 105 Base Shear Coefficient Calculator

A static website (HTML, CSS, JavaScript, no build step) that calculates the horizontal base shear coefficient by the Equivalent Static Method. It is based on the "Base Shear Coefficient calculation" Excel sheet and NBC 105:2025 (Seismic Design of Buildings in Nepal).

## Outputs
Z, I, T, Ch(T), C(T), Cs(T), Cd(T1) for ULS and SLS, height exponent k, allowable drift and displacement, base shear V (if W is given) and a design spectrum plot.

## Run locally
Open `index.html` in a browser, or run `python3 -m http.server` in this folder.

## Publish on GitHub Pages
1. Create a repository and upload all files in this folder (keep the folder structure, including the hidden `.github` and `.nojekyll`).
2. In the repository go to Settings, Pages, and set Source to "GitHub Actions". Pushing to `main` then deploys the site.
   Alternatively set Source to "Deploy from a branch", branch `main`, folder `/ (root)` and delete `.github/workflows/pages.yml`.

## Files
- `index.html`: page markup
- `css/style.css`: styles (light and dark theme)
- `js/data.js`: Annex C zone factors for all 753 local units
- `js/app.js`: calculation and interface

## Differences from the Excel sheet
- Zone factors come from Annex C of NBC 105:2025 (the sheet has about 100 cities with older values).
- Accidental eccentricity is shown as +/-0.05b (Cl. 5.6); the sheet uses 0.1.
- Clause numbers follow the 2025 text.
- K values (1.8, 1.8, 1.8, 0.8) and the Ch(T) equation are taken from the sheet, because they were not readable in the extracted 2025 text. Check them against the printed code. As in the sheet, the descending branch is used up to 6 s.

Calculated results match the Excel sheet to 1e-9 on six test cases. This tool is an aid; verify results before using them in design.
