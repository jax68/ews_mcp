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
import type { AttachmentMeta } from '../utils/types.js';

export class AttachmentTools {
  constructor(private client: SoapClient) {}

  /**
   * get_attachment: Download an attachment (returns base64 content).
   */
  async getAttachment(args: {
    attachment_id: string;
    mailbox?: string;
  }): Promise<{
    id: string;
    file_name: string;
    content_type: string;
    size: number;
    content: string;
  }> {
    const soapBody = buildGetAttachment(args.attachment_id);
    const response = await this.client.send(soapBody, args.mailbox);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'GetAttachment');
    return parseAttachment(msg);
  }

  /**
   * create_attachment: Add attachments to a message/item.
   */
  async createAttachment(args: {
    parent_item_id: string;
    attachments: Array<{ file_name: string; content: string; content_type?: string }>;
    mailbox?: string;
  }): Promise<{ attachments: AttachmentMeta[] }> {
    const soapBody = buildCreateAttachment(args.parent_item_id, args.attachments);
    const response = await this.client.send(soapBody, args.mailbox);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'CreateAttachment');
    const created = parseCreatedAttachmentIds(msg);

    return { attachments: created };
  }

  /**
   * delete_attachment: Delete attachments by their IDs.
   */
  async deleteAttachment(args: {
    attachment_ids: string[];
    mailbox?: string;
  }): Promise<{ success: boolean }> {
    const soapBody = buildDeleteAttachment(args.attachment_ids);
    const response = await this.client.send(soapBody, args.mailbox);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'DeleteAttachment');

    return { success: true };
  }
}
