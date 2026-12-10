# PrepareKora Studio

A browser-based educational content creation platform for creating structured question papers and bilingual study materials.

## Features

- MCQ content parser
- Structured question management
- English and Assamese content support
- Mathematical expression formatting
- Subject and subtopic management
- PDF question paper generation
- QR code integration
- Workspace PIN verification through backend API
- Admin email/password authentication
- Session management and expiration
- Automatic logout after inactivity

## Technology Stack

- HTML5
- CSS3
- JavaScript
- Cloudflare Workers
- REST API
- jsPDF
- html2canvas
- KaTeX

## Architecture

**Frontend:** HTML, CSS and JavaScript.

**Backend/API:** Cloudflare Workers.

**Authentication:** Backend API-based admin email/password authentication and workspace PIN verification.

**Document Generation:** jsPDF and html2canvas.

**Mathematical Rendering:** KaTeX.

## Project Structure

- `index.html` – Main application interface
- `app.js` – Application logic
- `studio.js` – Studio and administration features
- `mcq-parser.js` – MCQ parsing engine
- `mcq.js` – MCQ management
- `math.js` – Mathematical formatting
- `pdf-generator.js` – PDF generation
- `state.js` – Application state management
- `styles.css` – Main styles

## Project Purpose

Developed to simplify the creation of structured, bilingual educational question papers and printable study materials.

## Developer

Yadav Subba

GitHub: https://github.com/yadavwebtechnologies-softwares
## Application Screenshots

### PIN Gate
![PIN Gate](screenshots/pin.png)

### Create Paper
![Create Paper](screenshots/create-paper.png)

### Math Paper Creation
![Math Paper Creation](screenshots/math-create.png)

### Settings
![Settings](screenshots/setings.png)

### PDF Preview
![PDF Preview](screenshots/pdf.png)
