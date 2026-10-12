// Helpers for navigating parsed SOAP envelopes.
//
// Per the SOAP 1.1 specification (http://schemas.xmlsoap.org/soap/envelope/) and
// XML Namespaces (https://www.w3.org/TR/REC-xml-names/), namespace prefixes are
// arbitrary local aliases — only the namespace URI and the element's local name
// are fixed by the spec. Our Exchange server responds with the `s:` prefix
// (`s:Envelope`, `s:Body`), which is tried FIRST here so behavior is identical
// to the previous hardcoded lookups. The generic fallback (match by local name)
// exists only so that a differently-prefixed document (e.g. `soap:Envelope`,
// as sent in outbound requests) does not break parsing; it never changes the
// result when the `s:`-prefixed key is present.

/** Exact `s:<localName>` key first (legacy path), then any key with the same local name. */
function findKey(obj: any, localName: string): string | undefined {
  if (!obj || typeof obj !== 'object') return undefined;
  if (`s:${localName}` in obj) return `s:${localName}`;
  if (localName in obj) return localName;
  return Object.keys(obj).find((k) => k === localName || k.endsWith(`:${localName}`));
}

export function getChild(parent: any, localName: string): any | undefined {
  if (!parent || typeof parent !== 'object') return undefined;
  const key = findKey(parent, localName);
  return key ? parent[key] : undefined;
}

/** Reads an attribute (e.g. '@_Id') of a child element by local name, prefix-agnostic. */
export function getChildAttr(parent: any, childLocalName: string, attrName: string): string | undefined {
  const el = getChild(parent, childLocalName);
  if (!el || typeof el !== 'object') return undefined;
  const value = el[`@_${attrName}`];
  return value !== undefined ? String(value) : undefined;
}

export function getEnvelope(parsed: any): any | undefined {
  return getChild(parsed, 'Envelope');
}

export function getBody(envelope: any): any | undefined {
  return getChild(envelope, 'Body');
}

// Body-level operation response element, e.g. GetItemResponse / m:GetItemResponse.
export function getBodyElement(body: any, localName: string): any | undefined {
  return getChild(body, localName);
}
