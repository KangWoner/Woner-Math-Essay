
fetch('http://localhost:3001/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'hello', university: '아주대', year: '2025' })
})
    .then(res => res.text().then(text => ({ status: res.status, text })))
    .then(console.log)
    .catch(console.error);
