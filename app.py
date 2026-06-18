import xml.etree.ElementTree as ET
import urllib.request
import re
import html
import time
import threading
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Feed URL
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache
CACHE = {
    "data": None,
    "expiry": 0
}
CACHE_LOCK = threading.Lock()
CACHE_TTL = 600  # 10 minutes

# Atom namespace
ATOM_NS = {"atom": "http://www.w3.org/2005/Atom"}

def clean_html_to_plaintext(html_content):
    """Converts HTML content to clean plaintext suitable for tweets, formatting code elements with backticks."""
    if not html_content:
        return ""
    # Enclose code tags in backticks
    text = re.sub(r'</?(code|pre)[^>]*>', '`', html_content)
    # Replace layout block tags with newlines
    text = re.sub(r'</?(p|br|div|li|tr|h\d)[^>]*>', '\n', text)
    # Strip any remaining HTML tags
    text = re.sub(r'<[^>]+>', '', text)
    # Decode HTML entities
    text = html.unescape(text)
    # Normalize spacing and line endings
    lines = [line.strip() for line in text.split('\n')]
    cleaned_lines = []
    for line in lines:
        line = re.sub(r'[ \t]+', ' ', line)
        if line:
            cleaned_lines.append(line)
    return '\n'.join(cleaned_lines)

def extract_links_from_body(html_content):
    """Extracts all hyperlinks (URL and anchor text) from the HTML content."""
    if not html_content:
        return []
    raw_links = re.findall(r'<a\s+[^>]*href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', html_content, flags=re.IGNORECASE)
    links = []
    seen_urls = set()
    for url, text in raw_links:
        # Strip tags inside link text if any
        clean_text = re.sub(r'<[^>]+>', '', text).strip()
        url = url.strip()
        # Clean up relative URLs to absolute Google Cloud URLs if necessary
        if url.startswith('/'):
            url = f"https://cloud.google.com{url}"
        elif url.startswith('docs.cloud.google.com'):
            url = f"https://{url}"
            
        if url not in seen_urls:
            seen_urls.add(url)
            links.append({
                "url": url,
                "text": clean_text or url
            })
    return links

def fetch_and_parse_feed():
    """Fetches the Google Cloud BigQuery Release Notes RSS feed and parses it into structured updates."""
    req = urllib.request.Request(
        FEED_URL, 
        headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
    )
    with urllib.request.urlopen(req, timeout=15) as response:
        xml_data = response.read()
    
    root = ET.fromstring(xml_data)
    
    updates = []
    # Loop over Atom entries
    for entry in root.findall("atom:entry", ATOM_NS):
        entry_title = entry.find("atom:title", ATOM_NS)
        entry_id = entry.find("atom:id", ATOM_NS)
        entry_updated = entry.find("atom:updated", ATOM_NS)
        entry_link = entry.find("atom:link[@rel='alternate']", ATOM_NS)
        entry_content = entry.find("atom:content", ATOM_NS)
        
        date_str = entry_title.text.strip() if entry_title is not None else ""
        raw_id = entry_id.text.strip() if entry_id is not None else ""
        iso_date = entry_updated.text.strip() if entry_updated is not None else ""
        source_link = entry_link.attrib.get("href", "").strip() if entry_link is not None else ""
        content_html = entry_content.text if entry_content is not None else ""
        
        if not content_html:
            continue
            
        # Parse the HTML content to extract multiple release updates per day
        parts = re.split(r'<h3>(.*?)</h3>', content_html, flags=re.IGNORECASE)
        
        # If there is content before the first h3, label it as General
        if parts[0].strip():
            clean_check = re.sub(r'<[^>]+>', '', parts[0]).strip()
            if clean_check:
                body_html = parts[0].strip()
                plain_text = clean_html_to_plaintext(body_html)
                links = extract_links_from_body(body_html)
                updates.append({
                    "id": f"{raw_id}_0",
                    "date": date_str,
                    "iso_date": iso_date,
                    "source_link": source_link,
                    "type": "General",
                    "body": body_html,
                    "text": plain_text,
                    "links": links
                })
        
        # Loop through matched h3 headers and their bodies
        update_idx = 1
        for i in range(1, len(parts), 2):
            if i + 1 < len(parts):
                update_type = parts[i].strip()
                body_html = parts[i+1].strip()
                plain_text = clean_html_to_plaintext(body_html)
                links = extract_links_from_body(body_html)
                
                updates.append({
                    "id": f"{raw_id}_{update_idx}",
                    "date": date_str,
                    "iso_date": iso_date,
                    "source_link": source_link,
                    "type": update_type,
                    "body": body_html,
                    "text": plain_text,
                    "links": links
                })
                update_idx += 1
                
    return updates

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/notes')
def api_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    global CACHE
    with CACHE_LOCK:
        if force_refresh or CACHE['data'] is None or current_time > CACHE['expiry']:
            try:
                data = fetch_and_parse_feed()
                CACHE['data'] = data
                CACHE['expiry'] = current_time + CACHE_TTL
            except Exception as e:
                # If cache is valid but fetch failed, fall back to cache
                if CACHE['data'] is not None and not force_refresh:
                    return jsonify({
                        "status": "warning",
                        "message": f"Failed to refresh feed: {str(e)}. Displaying cached data.",
                        "notes": CACHE['data']
                    })
                return jsonify({
                    "status": "error",
                    "message": f"Error fetching release notes: {str(e)}"
                }), 500
                
        return jsonify({
            "status": "success",
            "notes": CACHE['data']
        })

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5001)
