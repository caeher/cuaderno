import type {
  Category,
  CreateCategoryInput,
  CreateTagInput,
  Tag,
  UpdateCategoryInput,
  UpdateTagInput,
} from "@/lib/domain/entities"
import { categoryRepository, tagRepository } from "@/lib/infrastructure/repositories"

export async function getAllCategories(): Promise<Category[]> {
  return categoryRepository.findAll()
}

export async function getCategoriesByOrganization(orgId: string): Promise<Category[]> {
  return categoryRepository.findByOrganization(orgId)
}

export async function getCategoryById(id: string): Promise<Category | null> {
  return categoryRepository.findById(id)
}

export async function getCategoryBySlug(slug: string, orgId?: string): Promise<Category | null> {
  return categoryRepository.findBySlug(slug, orgId)
}

export async function createCategory(input: CreateCategoryInput & { id?: string }): Promise<Category> {
  return categoryRepository.create(input)
}

export async function updateCategory(id: string, input: UpdateCategoryInput): Promise<Category | null> {
  return categoryRepository.update(id, input)
}

export async function deleteCategory(id: string): Promise<boolean> {
  return categoryRepository.delete(id)
}

export async function getAllTags(): Promise<Tag[]> {
  return tagRepository.findAll()
}

export async function getTagsByOrganization(orgId: string): Promise<Tag[]> {
  return tagRepository.findByOrganization(orgId)
}

export async function getTagById(id: string): Promise<Tag | null> {
  return tagRepository.findById(id)
}

export async function createTag(input: CreateTagInput & { id?: string }): Promise<Tag> {
  return tagRepository.create(input)
}

export async function updateTag(id: string, input: UpdateTagInput): Promise<Tag | null> {
  return tagRepository.update(id, input)
}

export async function deleteTag(id: string): Promise<boolean> {
  return tagRepository.delete(id)
}
