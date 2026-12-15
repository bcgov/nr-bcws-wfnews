package ca.bc.gov.nrs.wfnews.persistence.v1.dto;

import java.io.Serial;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class AppVersionPolicyDto extends AuditDto<AppVersionPolicyDto> {
	@Serial
	private static final long serialVersionUID = 1L;
	private static final Logger logger = LoggerFactory.getLogger(AppVersionPolicyDto.class);

	public static final String PLATFORM_ANDROID = "ANDROID";
	public static final String PLATFORM_IOS = "IOS";

	private String platform;
	private Integer latestBuild;
	private Integer minimumBuild;

	public AppVersionPolicyDto() {
	}

	public AppVersionPolicyDto(AppVersionPolicyDto dto) {
		this.platform = dto.platform;
		this.latestBuild = dto.latestBuild;
		this.minimumBuild = dto.minimumBuild;
		this.revisionCount = dto.revisionCount;
		this.createUser = dto.createUser;
		this.createDate = dto.createDate;
		this.updateUser = dto.updateUser;
		this.updateDate = dto.updateDate;
	}

	public String getPlatform() {
		return platform;
	}

	public void setPlatform(String platform) {
		this.platform = platform;
	}

	public Integer getLatestBuild() {
		return latestBuild;
	}

	public void setLatestBuild(Integer latestBuild) {
		this.latestBuild = latestBuild;
	}

	public Integer getMinimumBuild() {
		return minimumBuild;
	}

	public void setMinimumBuild(Integer minimumBuild) {
		this.minimumBuild = minimumBuild;
	}

	@Override
	public AppVersionPolicyDto copy() {
		return new AppVersionPolicyDto(this);
	}

	@Override
	public Logger getLogger() {
		return logger;
	}

	@Override
	public boolean equalsAll(AppVersionPolicyDto other) {
		boolean result = false;

		if (other == null) {
			logger.info("other AppVersionPolicyDto is null");
		} else {
			result = true;
			result = result && equals("platform", platform, other.platform);
			result = result && equals("latestBuild", latestBuild, other.latestBuild);
			result = result && equals("minimumBuild", minimumBuild, other.minimumBuild);
		}

		return result;
	}

	@Override
	public boolean equalsBK(AppVersionPolicyDto other) {
		boolean result = false;

		if (other != null) {
			result = true;
			result = result && ((platform == null && other.platform == null)
					|| (platform != null && platform.equals(other.platform)));
		}

		return result;
	}
}
