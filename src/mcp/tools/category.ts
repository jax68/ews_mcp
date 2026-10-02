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
  color: number; // 0=Red, 1=Orange, 3=Yellow, 4=Green, 7=Blue, 8=Purple, -1=None
  colorName?: string; // Human-readable color name
  guid: string;
  usageCount?: number;
  lastSessionUsed?: number;
  lastTimeUsed?: string;
  lastTimeUsedNotes?: string;
  lastTimeUsedJournal?: string;
  lastTimeUsedContacts?: string;
  lastTimeUsedTasks?: string;
  lastTimeUsedCalendar?: string;
  lastTimeUsedMail?: string;
  keyboardShortcut?: number;
  renameOnFirstUse?: number;
}

export class CategoryTools {
  constructor(private client: SoapClient) {}

  /**
   * Get list of all categories from master list
   */
  async listCategories(mailbox?: string): Promise<{ categories: Category[] }> {
    logger.debug(`[CategoryTools] listCategories called`);
    
    try {
      logger.debug(`[CategoryTools] Step 1: Building SOAP request`);
      const soapBody = buildGetUserConfiguration(mailbox);
      logger.debug(`[CategoryTools] Step 2: SOAP request built, sending to EWS`);
      
      const response = await this.client.send(soapBody, SOAP_ACTIONS.GetUserConfiguration);
      logger.debug(`[CategoryTools] Step 3: Response received, length: ${response.length}`);
      
      logger.debug(`[CategoryTools] Step 4: Parsing SOAP response`);
      const parsed = parseSoapResponse(response);
      logger.debug(`[CategoryTools] Step 5: Parsed response, keys: ${Object.keys(parsed).join(', ')}`);
      
      logger.debug(`[CategoryTools] Step 6: Extracting response message`);
      const msg = extractResponseMessage(parsed, 'GetUserConfiguration');
      logger.debug(`[CategoryTools] Step 7: Extracted message, keys: ${Object.keys(msg).join(', ')}`);
      logger.debug(`[CategoryTools] Step 8: Message content (first 500 chars): ${JSON.stringify(msg).substring(0, 500)}`);
      
      logger.debug(`[CategoryTools] Step 9: Parsing category list`);
      const categories = parseCategoryList(msg);
      logger.debug(`[CategoryTools] Step 10: Parsed ${categories.length} categories`);

      // Map color codes to names
      const colorMap: Record<number, string> = {
        0: 'Red',
        1: 'Orange',
        2: 'Peach',
        3: 'Yellow',
        4: 'Green',
        5: 'Teal',
        6: 'Olive',
        7: 'Blue',
        8: 'Purple',
        9: 'Cranberry',
        10: 'Steel',
        11: 'DarkSteel',
        12: 'Gray',
        13: 'DarkGray',
        14: 'Black',
        15: 'DarkRed',
        16: 'DarkOrange',
        17: 'DarkBrown',
        18: 'DarkYellow',
        19: 'DarkGreen',
        20: 'DarkTeal',
        21: 'DarkOlive',
        22: 'DarkBlue',
        23: 'DarkPurple',
        24: 'DarkCranberry',
        [-1]: 'None',
      };

      const categoriesWithNames: Category[] = categories.map(cat => ({
        ...cat,
        colorName: colorMap[cat.color] || 'Unknown',
      }));

      return { categories: categoriesWithNames };
    } catch (error: any) {
      logger.error(`[CategoryTools] EXCEPTION CAUGHT: ${error.message}`);
      logger.error(`[CategoryTools] Error stack: ${error.stack}`);
      logger.error(`[CategoryTools] Error name: ${error.name}`);
      
      // If CategoryList doesn't exist, return empty list
      if (error.message?.includes('ErrorItemNotFound') || error.message?.includes('not found in the store')) {
        logger.debug(`[CategoryTools] CategoryList not found, returning empty list`);
        return { categories: [] };
      }
      
      logger.error(`[CategoryTools] Re-throwing error`);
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

        // Map color names to numeric codes
        const colorMap: Record<string, number> = {
          'Red': 0,
          'Orange': 1,
          'Peach': 2,
          'Yellow': 3,
          'Green': 4,
          'Teal': 5,
          'Olive': 6,
          'Blue': 7,
          'Purple': 8,
          'Cranberry': 9,
          'Steel': 10,
          'DarkSteel': 11,
          'Gray': 12,
          'DarkGray': 13,
          'Black': 14,
          'DarkRed': 15,
          'DarkOrange': 16,
          'DarkBrown': 17,
          'DarkYellow': 18,
          'DarkGreen': 19,
          'DarkTeal': 20,
          'DarkOlive': 21,
          'DarkBlue': 22,
          'DarkPurple': 23,
          'DarkCranberry': 24,
          'None': -1,
        };

        const newCategory: Category = {
          name: args.category_name,
          color: args.color ? (colorMap[args.color] ?? -1) : -1,
          guid: `{${crypto.randomUUID().toUpperCase()}}`,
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

        // Map color names to numeric codes
        const colorMap: Record<string, number> = {
          'Red': 0,
          'Orange': 1,
          'Peach': 2,
          'Yellow': 3,
          'Green': 4,
          'Teal': 5,
          'Olive': 6,
          'Blue': 7,
          'Purple': 8,
          'Cranberry': 9,
          'Steel': 10,
          'DarkSteel': 11,
          'Gray': 12,
          'DarkGray': 13,
          'Black': 14,
          'DarkRed': 15,
          'DarkOrange': 16,
          'DarkBrown': 17,
          'DarkYellow': 18,
          'DarkGreen': 19,
          'DarkTeal': 20,
          'DarkOlive': 21,
          'DarkBlue': 22,
          'DarkPurple': 23,
          'DarkCranberry': 24,
          'None': -1,
        };

        const category = categories.find(c => c.name === args.category_name);
        if (!category) {
          throw new Error(`Category '${args.category_name}' not found`);
        }

        category.color = colorMap[args.color] ?? -1;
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
          color: -1,
          colorName: 'None',
          guid: `{${crypto.randomUUID().toUpperCase()}}`,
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
