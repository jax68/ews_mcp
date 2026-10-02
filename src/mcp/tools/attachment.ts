import { SoapClient } from '../ews/soap-client.js';
import {
  buildGetAttachment,
  buildCreateAttachment,
  buildDeleteAttachment,
} from '../ews/soap-builder.js';
import {
  parseSoapResponse,
  extractResponseMessage,
  parseAttachment,
  parseCreatedAttachmentIds,
} from '../ews/soap-parser.js';
import { SOAP_ACTIONS } from '../ews/types.js';
import type { AttachmentMeta } from '../utils/types.js';
import { CategoryTools } from './category.js';

export class AttachmentTools {
  constructor(private client: SoapClient, private categoryTools?: CategoryTools) {}

  async getAttachment(args: {
    attachment_id: string;
    mailbox?: string;
  }): Promise<{
    id: string;
    file_name: string;
    content_type: string;
    content: string;
  }> {
    const soapBody = buildGetAttachment(args.attachment_id);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.GetAttachment);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'GetAttachment');
    return parseAttachment(msg);
  }

  async createAttachment(args: {
    parent_item_id: string;
    attachments: Array<{ file_name: string; content: string; content_type?: string }>;
    mailbox?: string;
  }): Promise<{ attachments: AttachmentMeta[] }> {
    const soapBody = buildCreateAttachment(args.parent_item_id, args.attachments);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.CreateAttachment);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'CreateAttachment');
    const created = parseCreatedAttachmentIds(msg);

    return { attachments: created };
  }

  async deleteAttachment(args: {
    attachment_ids: string[];
    mailbox?: string;
  }): Promise<{}> {
    const soapBody = buildDeleteAttachment(args.attachment_ids);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.DeleteAttachment);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'DeleteAttachment');

    return {};
  }
}
