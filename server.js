// server.js
// This is the Node.js/Express application for the URL Shortener API.

const express = require('express');
const mongoose = require('mongoose');
const path = require('path');

const app = express();
const PORT = 3000; // Exposed on port 3000 inside the container

// --- 1. MongoDB Connection ---
// CRITICAL: The host is 'db', which is the service name defined in docker-compose.yaml.
// Docker's internal DNS resolves 'db' to the MongoDB container's IP address.
const MONGO_URI = 'mongodb://db:27017/url-shortener-db';

// Connect to MongoDB
mongoose.connect(MONGO_URI)
    .then(() => console.log('Successfully connected to MongoDB service: db'))
    .catch(err => console.error('MongoDB connection error:', err));


// --- 2. Database Schema and Model ---
const urlSchema = new mongoose.Schema({
    shortId: {
        type: String,
        required: true,
        unique: true,
    },
    redirectURL: {
        type: String,
        required: true,
    },
    visitHistory: [{ timestamp: { type: Number } }],
});

const Url = mongoose.model('Url', urlSchema);


// --- 3. Utility Function ---
// Simple random ID generator for the short link
function generateShortId() {
    return Math.random().toString(36).substring(2, 8); // 6-character alphanumeric string
}

// --- 4. Middleware ---
app.use(express.json()); // For parsing application/json
app.use(express.urlencoded({ extended: true })); // For parsing application/x-www-form-urlencoded

// --- 5. Routes ---

// Serve the minimal frontend HTML
app.get('/', (req, res) => {
    // In a real application, this would serve static files from a dedicated frontend service.
    // For simplicity, we embed the client-side logic here.
    res.send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Containerized URL Shortener</title>
            <script src="https://cdn.tailwindcss.com"></script>
            <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
            <style>
                body { font-family: 'Inter', sans-serif; }
            </style>
        </head>
        <body class="bg-gray-100 min-h-screen flex items-center justify-center p-4">
            <div class="bg-white p-8 rounded-xl shadow-2xl w-full max-w-md">
                <h1 class="text-3xl font-bold text-gray-800 mb-6 text-center">Docker-Compose URL Shortener</h1>
                
                <input type="url" id="longUrl" placeholder="Enter long URL (e.g., https://google.com)" 
                       class="w-full p-3 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500 mb-4" required />
                
                <button onclick="shortenUrl()" 
                        class="w-full bg-blue-600 text-white font-semibold p-3 rounded-lg hover:bg-blue-700 transition duration-150 shadow-md">
                    Shorten URL
                </button>
                
                <div id="result" class="mt-6 p-4 bg-yellow-50 border-l-4 border-yellow-400 text-yellow-800 rounded-lg hidden">
                    <p class="font-medium">Your short link is:</p>
                    <a id="shortLink" href="#" target="_blank" class="text-blue-600 hover:text-blue-800 font-bold break-all"></a>
                </div>
                
                <div id="error" class="mt-6 p-4 bg-red-50 border-l-4 border-red-400 text-red-800 rounded-lg hidden">
                    <p id="errorMessage"></p>
                </div>

                <script>
                    const shortenUrl = async () => {
                        const longUrl = document.getElementById('longUrl').value;
                        const resultDiv = document.getElementById('result');
                        const errorDiv = document.getElementById('error');
                        const errorMessage = document.getElementById('errorMessage');
                        
                        // Clear previous states
                        resultDiv.classList.add('hidden');
                        errorDiv.classList.add('hidden');

                        if (!longUrl) {
                            errorMessage.textContent = 'Please enter a valid URL.';
                            errorDiv.classList.remove('hidden');
                            return;
                        }

                        try {
                            const response = await fetch('/shorten', {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json'
                                },
                                body: JSON.stringify({ url: longUrl })
                            });

                            const data = await response.json();

                            if (response.ok) {
                                const shortLinkAnchor = document.getElementById('shortLink');
                                const shortUrl = \`\${window.location.origin}/\${data.id}\`;
                                shortLinkAnchor.href = shortUrl;
                                shortLinkAnchor.textContent = shortUrl;
                                resultDiv.classList.remove('hidden');
                                document.getElementById('longUrl').value = ''; // Clear input
                            } else {
                                errorMessage.textContent = data.message || 'An unknown error occurred during shortening.';
                                errorDiv.classList.remove('hidden');
                            }
                        } catch (err) {
                            console.error('Fetch error:', err);
                            errorMessage.textContent = 'Failed to connect to the API service.';
                            errorDiv.classList.remove('hidden');
                        }
                    };
                </script>
            </div>
        </body>
        </html>
    `);
});


// Endpoint to shorten a URL
app.post('/shorten', async (req, res) => {
    const { url } = req.body;
    
    if (!url) {
        return res.status(400).json({ message: 'URL is required' });
    }

    try {
        const shortId = generateShortId();
        
        const newUrl = new Url({
            shortId,
            redirectURL: url,
        });

        await newUrl.save();
        
        // Respond with the generated ID
        res.status(201).json({ id: shortId });
    } catch (error) {
        console.error('Error shortening URL:', error);
        res.status(500).json({ message: 'Internal server error while saving data.' });
    }
});


// Endpoint for redirection (must be below other defined routes)
app.get('/:shortId', async (req, res) => {
    const { shortId } = req.params;

    try {
        const entry = await Url.findOne({ shortId });
        
        if (entry) {
            // Update visit history
            entry.visitHistory.push({ timestamp: Date.now() });
            await entry.save();
            
            // Redirect the user
            return res.redirect(entry.redirectURL);
        } else {
            return res.status(404).send('URL not found.');
        }
    } catch (error) {
        console.error('Error during redirection:', error);
        return res.status(500).send('Internal server error.');
    }
});


// --- 6. Start Server ---
app.listen(PORT, () => {
    console.log(\`API Service running on http://localhost:\${PORT}\`);
});