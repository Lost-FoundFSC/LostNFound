## L&F Frontend — React Application

The FSC Lost & Found frontend is developed using **React, Vite, JavaScript, HTML, and CSS**.

The application provides a responsive interface for students and staff to navigate the Lost & Found system.

### Current Features
- Responsive homepage based on the team's Figma designs
- Animated, collapsible navigation sidebar
- FSC Lost & Found branding and logos
- Forms and Sign In navigation
- Possible-match lookup for lost reports in the current browser session
- Reusable React components and CSS styles
- Placeholder pages for features under development

### Prerequisites

Before running the application, install:

- [Git](https://git-scm.com/downloads)
- [Node.js LTS](https://nodejs.org/)
- [Visual Studio Code](https://code.visualstudio.com/) (recommended)

### 1. Clone the Repository

Open a terminal and run:

```bash
git clone https://github.com/pothhc-skool/LostNFound.git
cd LostNFound
```

### 2. Switch to the Frontend Branch

The latest React homepage is currently on the `feature/homepage-react` branch.

```bash
git fetch origin
git switch --track origin/feature/homepage-react
```

If you already have this branch locally:

```bash
git switch feature/homepage-react
```

### 3. Navigate to the Frontend

```bash
cd frontend
```

### 4. Install Dependencies

```bash
npm install
```

### 5. Start the Development Server

```bash
npm run dev
```

Open the local URL displayed in the terminal, typically:

http://localhost:5173/

The FSC Lost & Found homepage should now appear in your browser.

The **Possible Matches** view automatically loads results for lost reports submitted in the current browser session. Form IDs are kept in `sessionStorage` so they survive page refreshes in that tab; they are not linked to a signed-in account. The view displays ranked found reports and a comparison score based on item name, category, date, and location; this score is not a probability or ownership decision. The endpoint omits contact details, descriptions, and photos. The development default API is `http://localhost:8000/api/reports/`, matching the report form; configure Django CORS to permit the Vite origin.

### Campus map on the report form

The **Approximate location** section of the report form shows a map of the Farmingdale State College campus, made with [Leaflet](https://leafletjs.com/) and [OpenStreetMap](https://www.openstreetmap.org/) map tiles. It needs **no API key, account, credit card, or billing**. Students and Campus Security can tap the map (or drag the pin) to mark where an item was lost or found, or press **Use my current location (GPS)** to drop the pin from the device's location. The pin is saved with the report as `mapLatitude`, `mapLongitude`, `mapSource` (`map` or `gps`), and `mapAccuracy` (meters, GPS only). Pins must be on the main campus; the backend checks this too.

Notes:

- OpenStreetMap's free tiles are fine for a class project, but their [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) asks heavy-traffic sites to use another tile provider, and the "© OpenStreetMap contributors" credit on the map must stay.
- If the map cannot load (for example, no internet), the form still works: the GPS button, campus location list, and location description can still be used.
- Browsers only allow GPS on `https://` sites and `localhost`.

The campus location list is in `src/data/campusLocations.js` and must match `backend/reports/locations.py` (a backend test checks this).

### 6. Stop the Server

Press **Control + C** in the terminal.

### 7. Run the Application Again

From the repository root:

```bash
cd frontend
npm run dev
```

### 8. Get the Latest Changes

From the repository root:

```bash
git switch feature/homepage-react
git pull origin feature/homepage-react
```

Run `npm install` again if dependencies have changed.

### Windows PowerShell Troubleshooting

If PowerShell blocks npm scripts, use:

```powershell
npm.cmd install
npm.cmd run dev
```

### Project Folder Structure

```text
LostNFound/
├── frontend/
│   ├── public/
│   │   └── images/
│   │       └── branding/
│   ├── src/
│   │   ├── components/
│   │   ├── data/
│   │   ├── pages/
│   │   ├── styles/
│   │   ├── App.jsx
│   │   └── App.css
│   ├── package.json
│   └── index.html
└── README.md
```

### Development Notes

- Each webpage will be developed as an individual React component.
- Shared navigation and visual elements will be stored in `components/`.
- Reusable CSS variables will help maintain consistent branding.
- Future pages will follow the existing Figma designs.
- The frontend currently provides a demonstration interface; backend functionality and authentication will be integrated separately.

### GitHub Repository

https://github.com/pothhc-skool/LostNFound

**Current frontend branch:** `feature/homepage-react`