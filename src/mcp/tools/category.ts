import { SoapClient } from '../ews/soap-client.js';
import {
  buildGetUserConfiguration,
  buildSetUserConfiguration,
  buildUpdateItemCategories,
} from '../ews/soap-builder.js';
import {
  parseSoapResponse,
  extractResponseMessage,
  parseCategoryList,
  buildCategoryListXml,
} from '../ews/soap-parser.js';
import { SOAP_ACTIONS } from '../ews/types.js';
import { logger } from '../logger.js';
import crypto from 'crypto';

export interface Category {
  name: string;
  color: string;
  guid: string;
}

export class CategoryTools {
  constructor(private client: SoapClient) {}

  /**
   * Get list of all categories from master list
   */
  async listCategories(mailbox?: string): Promise<{ categories: Category[] }> {
    logger.debug(`[CategoryTools] listCategories called`);
    
    try {
      const soapBody = buildGetUserConfiguration(mailbox);
      const response = await this.client.send(soapBody, SOAP_ACTIONS.GetUserConfiguration);
      const parsed = parseSoapResponse(response);
      const msg = extractResponseMessage(parsed, 'GetUserConfiguration');
      const categories = parseCategoryList(msg);

      return { categories };
    } catch (error: any) {
      // If CategoryList doesn't exist, return empty list
      if (error.message?.includes('ErrorItemNotFound') || error.message?.includes('not found in the store')) {
        logger.debug(`[CategoryTools] CategoryList not found, returning empty list`);
        return { categories: [] };
      }
      throw error;
    }
  }

  /**
   * Manage categories: add, remove, rename, change color
   */
  async manageCategories(args: {
    action: 'add' | 'remove' | 'rename' | 'change_color';
    category_name: string;
    new_name?: string;
    color?: string;
    mailbox?: string;
  }): Promise<{ success: boolean; category?: Category }> {
    logger.debug(`[CategoryTools] manageCategories called with action: ${args.action}`);

    // Get current categories
    const { categories } = await this.listCategories(args.mailbox);

    let updatedCategories = [...categories];

    switch (args.action) {
      case 'add': {
        // Check if category already exists
        if (categories.some(c => c.name === args.category_name)) {
          throw new Error(`Category '${args.category_name}' already exists`);
        }

        const newCategory: Category = {
          name: args.category_name,
          color: args.color || 'None',
          guid: crypto.randomUUID(),
        };

        updatedCategories.push(newCategory);
        break;
      }

      case 'remove': {
        const index = categories.findIndex(c => c.name === args.category_name);
        if (index === -1) {
          throw new Error(`Category '${args.category_name}' not found`);
        }
        updatedCategories.splice(index, 1);
        break;
      }

      case 'rename': {
        if (!args.new_name) {
          throw new Error('new_name is required for rename action');
        }

        const category = categories.find(c => c.name === args.category_name);
        if (!category) {
          throw new Error(`Category '${args.category_name}' not found`);
        }

        if (categories.some(c => c.name === args.new_name)) {
          throw new Error(`Category '${args.new_name}' already exists`);
        }

        category.name = args.new_name;
        break;
      }

      case 'change_color': {
        if (!args.color) {
          throw new Error('color is required for change_color action');
        }

        const category = categories.find(c => c.name === args.category_name);
        if (!category) {
          throw new Error(`Category '${args.category_name}' not found`);
        }

        category.color = args.color;
        break;
      }
    }

    // Save updated categories
    const xmlData = buildCategoryListXml(updatedCategories);
    const base64Data = Buffer.from(xmlData, 'utf8').toString('base64');
    const soapBody = buildSetUserConfiguration(base64Data, args.mailbox);
    
    await this.client.send(soapBody, SOAP_ACTIONS.SetUserConfiguration);

    const updatedCategory = updatedCategories.find(c => c.name === (args.new_name || args.category_name));
    return { success: true, category: updatedCategory };
  }

  /**
   * Set categories for messages
   */
  async setMessagesCategories(args: {
    ids: string[];
    categories: string[];
    mode: 'replace' | 'add' | 'remove';
    auto_create?: boolean;
    mailbox?: string;
  }): Promise<{ success: boolean; created_categories?: string[] }> {
    logger.debug(`[CategoryTools] setMessagesCategories called with mode: ${args.mode}`);

    const autoCreate = args.auto_create || false;
    const createdCategories: string[] = [];

    // Get current categories from master list
    const { categories: masterCategories } = await this.listCategories(args.mailbox);
    const masterCategoryNames = new Set(masterCategories.map(c => c.name));

    // Check if all requested categories exist
    const missingCategories = args.categories.filter(c => !masterCategoryNames.has(c));

    if (missingCategories.length > 0) {
      if (!autoCreate) {
        throw new Error(
          `Categories not found in master list: ${missingCategories.join(', ')}. ` +
          `Create them first using manage_categories or set auto_create=true.`
        );
      }

      // Auto-create missing categories
      logger.debug(`[CategoryTools] Auto-creating categories: ${missingCategories.join(', ')}`);
      
      let updatedMasterCategories = [...masterCategories];
      for (const categoryName of missingCategories) {
        updatedMasterCategories.push({
          name: categoryName,
          color: 'None',
          guid: crypto.randomUUID(),
        });
        createdCategories.push(categoryName);
      }

      // Save updated master categories
      const xmlData = buildCategoryListXml(updatedMasterCategories);
      const base64Data = Buffer.from(xmlData, 'utf8').toString('base64');
      const soapBody = buildSetUserConfiguration(base64Data, args.mailbox);
      await this.client.send(soapBody, SOAP_ACTIONS.SetUserConfiguration);
    }

    // Update categories for each message
    for (const messageId of args.ids) {
      let finalCategories: string[];

      if (args.mode === 'replace') {
        finalCategories = args.categories;
      } else if (args.mode === 'add') {
        // Get current message categories (need to fetch message first)
        // For now, we'll use the provided categories as-is
        // TODO: Implement fetching current categories from message
        finalCategories = args.categories;
      } else if (args.mode === 'remove') {
        // Get current message categories and remove specified ones
        // For now, we'll set empty categories
        // TODO: Implement fetching current categories from message
        finalCategories = [];
      } else {
        finalCategories = args.categories;
      }

      const soapBody = buildUpdateItemCategories(messageId, finalCategories);
      await this.client.send(soapBody, SOAP_ACTIONS.UpdateItem);
    }

    return { 
      success: true, 
      created_categories: createdCategories.length > 0 ? createdCategories : undefined 
    };
  }
}
