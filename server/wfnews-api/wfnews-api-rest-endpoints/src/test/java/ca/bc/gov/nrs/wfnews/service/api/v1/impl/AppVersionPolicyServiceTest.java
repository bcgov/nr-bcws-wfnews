package ca.bc.gov.nrs.wfnews.service.api.v1.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.Serial;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import ca.bc.gov.nrs.common.persistence.dao.DaoException;
import ca.bc.gov.nrs.wfnews.api.rest.v1.resource.AppVersionPolicyResource;
import ca.bc.gov.nrs.wfnews.api.rest.v1.resource.PlatformVersionPolicyResource;
import ca.bc.gov.nrs.wfnews.persistence.v1.dao.AppVersionPolicyDao;
import ca.bc.gov.nrs.wfnews.persistence.v1.dto.AppVersionPolicyDto;
import ca.bc.gov.nrs.wfone.common.service.api.ValidationFailureException;
import ca.bc.gov.nrs.wfone.common.webade.authentication.WebAdeAuthentication;

public class AppVersionPolicyServiceTest {

	private static final ObjectMapper MAPPER = new ObjectMapper();

	private InMemoryAppVersionPolicyDao dao;
	private AppVersionPolicyServiceImpl service;

	@BeforeEach
	public void setUp() {
		this.dao = new InMemoryAppVersionPolicyDao();
		this.service = new AppVersionPolicyServiceImpl();
		this.service.setAppVersionPolicyDao(this.dao);
	}

	@Test
	public void missingRowsDefaultToZero() throws Exception {
		AppVersionPolicyResource result = this.service.getAppVersionPolicy();

		assertNotNull(result.getAndroid());
		assertEquals(0, result.getAndroid().getLatestBuild());
		assertEquals(0, result.getAndroid().getMinimumBuild());
		assertNotNull(result.getIos());
		assertEquals(0, result.getIos().getLatestBuild());
		assertEquals(0, result.getIos().getMinimumBuild());
	}

	@Test
	public void responseSerializesCleanlyWithoutAuditOrWrapperFields() throws Exception {
		seedRow(AppVersionPolicyDto.PLATFORM_ANDROID, 1099, 0, 3L, "IDIR\\JDOE");
		seedRow(AppVersionPolicyDto.PLATFORM_IOS, 413, 400, 2L, "IDIR\\JDOE");

		AppVersionPolicyResource result = this.service.getAppVersionPolicy();

		assertEquals(1099, result.getAndroid().getLatestBuild());
		assertEquals(0, result.getAndroid().getMinimumBuild());

		String json = MAPPER.writeValueAsString(result);
		JsonNode tree = MAPPER.readTree(json);
		assertEquals(1099, tree.path("android").path("latestBuild").asInt());
		assertEquals(0, tree.path("android").path("minimumBuild").asInt());
		assertEquals(413, tree.path("ios").path("latestBuild").asInt());
		assertEquals(400, tree.path("ios").path("minimumBuild").asInt());

		assertFalse(tree.has("@type"));
		assertFalse(tree.has("links"));
		assertFalse(tree.has("etag"));
		assertFalse(tree.path("android").has("updateUser"));
		assertFalse(tree.path("android").has("updateDate"));
		assertFalse(tree.path("android").has("revisionCount"));
	}

	@Test
	public void updateRecordsAuditInDatabaseAndAllowsLatestZeroWithPositiveMinimum() throws Exception {
		seedRow(AppVersionPolicyDto.PLATFORM_ANDROID, 1000, 0, 1L, "SYSTEM");
		seedRow(AppVersionPolicyDto.PLATFORM_IOS, 400, 0, 1L, "SYSTEM");

		AppVersionPolicyResource input = new AppVersionPolicyResource();
		input.setAndroid(new PlatformVersionPolicyResource(0, 950));
		input.setIos(new PlatformVersionPolicyResource(413, 410));

		AppVersionPolicyResource updated = this.service.updateAppVersionPolicy(
				input,
				authAs("IDIR\\TESTUSER"));

		assertEquals(0, updated.getAndroid().getLatestBuild());
		assertEquals(950, updated.getAndroid().getMinimumBuild());
		assertEquals(413, updated.getIos().getLatestBuild());
		assertEquals(410, updated.getIos().getMinimumBuild());

		AppVersionPolicyDto androidDto = this.dao.fetch(AppVersionPolicyDto.PLATFORM_ANDROID);
		assertEquals(2L, androidDto.getRevisionCount());
		assertEquals("IDIR\\TESTUSER", androidDto.getUpdateUser());
		assertNotNull(androidDto.getUpdateDate());

		AppVersionPolicyDto iosDto = this.dao.fetch(AppVersionPolicyDto.PLATFORM_IOS);
		assertEquals(2L, iosDto.getRevisionCount());
		assertEquals("IDIR\\TESTUSER", iosDto.getUpdateUser());
		assertNotNull(iosDto.getUpdateDate());
	}

	@Test
	public void updateInsertsWhenRowDoesNotExistYet() throws Exception {
		AppVersionPolicyResource input = new AppVersionPolicyResource();
		input.setAndroid(new PlatformVersionPolicyResource(1100, 1000));

		AppVersionPolicyResource updated = this.service.updateAppVersionPolicy(input, authAs("IDIR\\ADMIN"));

		assertEquals(1100, updated.getAndroid().getLatestBuild());
		assertEquals(1000, updated.getAndroid().getMinimumBuild());
		assertEquals(0, updated.getIos().getLatestBuild());
		assertEquals(0, updated.getIos().getMinimumBuild());

		AppVersionPolicyDto androidDto = this.dao.fetch(AppVersionPolicyDto.PLATFORM_ANDROID);
		assertEquals(0L, androidDto.getRevisionCount());
		assertEquals("IDIR\\ADMIN", androidDto.getUpdateUser());
	}

	@Test
	public void validationRejectsInvalidInputs() {
		assertThrows(ValidationFailureException.class,
				() -> this.service.updateAppVersionPolicy(null, authAs("U1")));

		assertThrows(ValidationFailureException.class,
				() -> this.service.updateAppVersionPolicy(new AppVersionPolicyResource(), authAs("U1")));

		AppVersionPolicyResource negative = new AppVersionPolicyResource();
		negative.setAndroid(new PlatformVersionPolicyResource(-1, 0));
		assertThrows(ValidationFailureException.class,
				() -> this.service.updateAppVersionPolicy(negative, authAs("U1")));

		AppVersionPolicyResource nullBuild = new AppVersionPolicyResource();
		nullBuild.setIos(new PlatformVersionPolicyResource(null, 100));
		assertThrows(ValidationFailureException.class,
				() -> this.service.updateAppVersionPolicy(nullBuild, authAs("U1")));

		AppVersionPolicyResource minGreaterThanLatest = new AppVersionPolicyResource();
		minGreaterThanLatest.setAndroid(new PlatformVersionPolicyResource(100, 200));
		ValidationFailureException ex = assertThrows(ValidationFailureException.class,
				() -> this.service.updateAppVersionPolicy(minGreaterThanLatest, authAs("U1")));
		assertTrue(ex.getValidationErrors().size() >= 1);
	}

	private void seedRow(String platform, int latest, int minimum, long revision, String user) {
		AppVersionPolicyDto dto = new AppVersionPolicyDto();
		dto.setPlatform(platform);
		dto.setLatestBuild(latest);
		dto.setMinimumBuild(minimum);
		dto.setRevisionCount(revision);
		dto.setCreateUser(user);
		dto.setCreateDate(new Date());
		dto.setUpdateUser(user);
		dto.setUpdateDate(new Date());
		this.dao.rows.put(platform, dto);
	}

	private static WebAdeAuthentication authAs(String userId) {
		return (WebAdeAuthentication) Proxy.newProxyInstance(
				WebAdeAuthentication.class.getClassLoader(),
				new Class<?>[] { WebAdeAuthentication.class },
				(proxy, method, args) -> {
					if ("getUserId".equals(method.getName())) {
						return userId;
					}
					if ("toString".equals(method.getName())) {
						return "StubWebAdeAuth(" + userId + ")";
					}
					return null;
				});
	}

	private static final class InMemoryAppVersionPolicyDao implements AppVersionPolicyDao {
		@Serial
		private static final long serialVersionUID = 1L;
		private final transient Map<String, AppVersionPolicyDto> rows = new LinkedHashMap<>();

		@Override
		public List<AppVersionPolicyDto> selectAll() throws DaoException {
			List<AppVersionPolicyDto> list = new ArrayList<>();
			for (AppVersionPolicyDto dto : this.rows.values()) {
				list.add(dto.copy());
			}
			return list;
		}

		@Override
		public AppVersionPolicyDto fetch(String platform) throws DaoException {
			AppVersionPolicyDto dto = this.rows.get(platform);
			return dto == null ? null : dto.copy();
		}

		@Override
		public void insert(AppVersionPolicyDto dto) throws DaoException {
			this.rows.put(dto.getPlatform(), dto.copy());
		}

		@Override
		public void update(AppVersionPolicyDto dto) throws DaoException {
			AppVersionPolicyDto copy = dto.copy();
			copy.setRevisionCount((copy.getRevisionCount() == null ? 0L : copy.getRevisionCount()) + 1L);
			this.rows.put(copy.getPlatform(), copy);
		}
	}
}
