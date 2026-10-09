import { SoapClient } from '../ews/soap-client.js';
import {
  buildGetAttachment,
  buildCreateAttachment,
  buildDeleteAttachment,
  buildGetItem,
} from '../ews/soap-builder.js';
import {
  parseSoapResponse,
  extractResponseMessage,
  parseAttachment,
  parseCreatedAttachmentIds,
  parseGetItemResponse,
} from '../ews/soap-parser.js';
import { SOAP_ACTIONS } from '../ews/types.js';
import type { AttachmentMeta, Attachment } from '../types.js';

export class AttachmentTools {
  constructor(private client: SoapClient) {}

  async getAttachment(args: {
    attachment_id: string;
    mailbox?: string;
  }): Promise<Attachment> {
    const soapBody = buildGetAttachment(args.attachment_id);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.GetAttachment);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'GetAttachment');
    return parseAttachment(msg);
  }

  async createAttachment(args: {
    parent_item_id: string;
    attachments?: Array<{ file_name: string; content: string; content_type?: string }>;
    message_ids?: string[];
    mailbox?: string;
  }): Promise<{ attachments: AttachmentMeta[] }> {
    const fileAttachments = args.attachments || [];
    const messageAttachments: Array<{ name: string; id: string }> = [];

    // Fetch subjects for message attachments
    if (args.message_ids && args.message_ids.length > 0) {
      for (const messageId of args.message_ids) {
        const getItemSoapBody = buildGetItem(messageId, ['subject']);
        const getItemResponse = await this.client.send(getItemSoapBody, SOAP_ACTIONS.GetItem);
        const getItemParsed = parseSoapResponse(getItemResponse);
        const getItemMsg = extractResponseMessage(getItemParsed, 'GetItem');
        const message = parseGetItemResponse(getItemMsg, ['subject']);
        messageAttachments.push({
          name: message.subject || 'Embedded Message',
          id: messageId,
        });
      }
    }

    const soapBody = buildCreateAttachment(args.parent_item_id, fileAttachments, messageAttachments);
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
