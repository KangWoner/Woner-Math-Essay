import http from 'http';

async function test() {
    try {
        console.log("Attempting to connect to http://localhost:3001/api/chat...");

        const options = {
            hostname: 'localhost',
            port: 3001,
            path: '/api/chat',
            method: 'OPTIONS'
        };

        const req = http.request(options, res => {
            console.log(`STATUS: ${res.statusCode}`);
            console.log(`HEADERS: ${JSON.stringify(res.headers)}`);
            res.on('data', (chunk) => { console.log(`BODY: ${chunk}`); });
            res.on('end', () => { console.log('No more data in response.'); });
        });

        req.on('error', (e) => {
            console.error(`problem with request: ${e.message}`);
        });

        req.end();

    } catch (e) {
        console.error("Script error:", e);
    }
}

test();
